// Configurateur de devis — 15 modèles exclusifs (voir config/pricingModels.js
// pour les données, MODELE_TARIFAIRE_15_MODELES.md pour les corrections
// appliquées). Remplace l'ancien système département/forfait/options : les 15
// modèles n'ont pas d'options interchangeables, chacun a sa propre structure de
// prix. Le calcul vit ICI, jamais confiance à un montant envoyé par le
// navigateur — routes/quotes.js ne fait que transmettre les clés choisies
// (modèle, zone, et palier le cas échéant), ce fichier recalcule tout depuis
// les prix de base en USD.
const pricingModels = require('../config/pricingModels');
const currency = require('./currency');

const ZONE_CURRENCY = { haiti: 'htg', na_diaspora: 'usd', europe: 'eur' };
const ZONE_BASE = { haiti: 'priceHaitiUsd', na_diaspora: 'priceIntlUsd', europe: 'priceIntlUsd' };

function getPublicConfig() {
  return {
    onglets: pricingModels.listOnglets(),
    models: pricingModels.listModels(),
    rates: currency.getRates(),
    zones: Object.keys(ZONE_CURRENCY),
  };
}

function convertAmount(amountUsd, cur) {
  if (amountUsd == null) return null;
  return Math.round(currency.convertFromUsd(amountUsd, cur) * 100) / 100;
}
function convertRange(rangeUsd, cur) {
  if (!rangeUsd) return null;
  return [convertAmount(rangeUsd[0], cur), convertAmount(rangeUsd[1], cur)];
}

// Résout un prix de base (priceHaitiUsd/priceIntlUsd) selon la zone — montant
// USD brut, AVANT conversion (utilisé pour usdRange, un repère commun en USD
// pour que l'admin compare des devis de zones différentes sans faire le calcul
// à la main).
function resolveZonedUsd(entry, zone) {
  return entry[ZONE_BASE[zone]];
}
function resolveZonedAmount(entry, zone, cur) {
  return convertAmount(resolveZonedUsd(entry, zone), cur);
}

function computeEstimate(modelKey, zone, tierKey) {
  const model = pricingModels.getModel(modelKey);
  if (!model || !ZONE_CURRENCY[zone]) return null;
  const cur = ZONE_CURRENCY[zone];
  const base = { modelKey, zone, currency: cur, billingPeriod: model.billingPeriod, pricingType: model.pricingType };
  let detail, usdRange;

  switch (model.pricingType) {
    case 'tiered': {
      const tier = model.tiers.find(t => t.key === tierKey);
      if (!tier) return null;
      if (tier.rangeUsd) {
        detail = { tierKey, rangeAmount: convertRange(tier.rangeUsd, cur), openEnded: !!tier.openEnded };
        usdRange = tier.rangeUsd;
      } else {
        const usd = resolveZonedUsd(tier, zone);
        detail = { tierKey, amount: convertAmount(usd, cur) };
        usdRange = [usd, usd];
      }
      break;
    }
    case 'fixed': {
      const usd = resolveZonedUsd(model, zone);
      detail = { amount: convertAmount(usd, cur) };
      usdRange = [usd, usd];
      break;
    }
    case 'fixedPlusPercent': {
      const usd = resolveZonedUsd(model.fixed, zone);
      detail = { fixedAmount: convertAmount(usd, cur), percentRange: model.percentRange, percentOf: model.percentOf };
      usdRange = [usd, usd];
      break;
    }
    case 'performance': {
      const setupUsdRange = model.setupUsd != null ? [model.setupUsd, model.setupUsd] : model.setupRangeUsd;
      detail = {
        setupAmount: model.setupUsd != null ? convertAmount(model.setupUsd, cur) : convertRange(model.setupRangeUsd, cur),
        perUnitRange: model.perLeadRangeUsd ? convertRange(model.perLeadRangeUsd, cur) : (model.perProfileRangeUsd ? convertRange(model.perProfileRangeUsd, cur) : null),
        commissionPercentRange: model.commissionPercentRange || null,
        scoringThreshold: model.scoringThreshold || null, scoringMethod: model.scoringMethod || null,
      };
      usdRange = setupUsdRange;
      break;
    }
    case 'oneShotOrInstitutional': {
      const institutionalUsdRange = zone === 'haiti' ? model.institutional.rangeLocalUsd : model.institutional.rangeIntlUsd;
      detail = {
        baseAmount: convertAmount(model.base.exampleUsd, cur), baseSplit: model.base.split,
        institutionalRange: convertRange(institutionalUsdRange, cur),
        tranches: model.institutional.tranches, surchargePercent: model.institutional.surchargePercent,
      };
      usdRange = [model.base.exampleUsd, model.base.exampleUsd];
      break;
    }
    case 'commissionOnSalary':
      detail = { commissionPercentRange: model.commissionPercentRange, basis: model.basis, deposit: model.deposit, guaranteeDaysRange: model.guaranteeDaysRange };
      usdRange = null; // pas de montant fixe possible, dépend du salaire du poste — jamais inventé
      break;
    case 'setupPlusMaintenance': {
      const setupUsd = model.setup.priceUsd != null ? model.setup.priceUsd : resolveZonedUsd(model.setup, zone);
      detail = {
        setupAmount: model.setup.priceUsd != null ? convertAmount(model.setup.priceUsd, cur) : resolveZonedAmount(model.setup, zone, cur),
        maintenanceAmount: model.maintenance.priceUsd != null ? convertAmount(model.maintenance.priceUsd, cur) : resolveZonedAmount(model.maintenance, zone, cur),
        maintenanceOptional: !!model.maintenance.optional,
      };
      usdRange = [setupUsd, setupUsd]; // estimation = le setup (ponctuel) ; la maintenance est une ligne récurrente séparée
      break;
    }
    case 'setupPlusCommission':
      detail = { setupAmount: convertAmount(model.setupUsd, cur), commissionPercentRange: model.commissionPercentRange, commissionOf: model.commissionOf };
      usdRange = [model.setupUsd, model.setupUsd];
      break;
    case 'range':
      detail = { rangeAmount: convertRange(model.rangeUsd, cur), openEnded: !!model.openEnded, tranches: model.tranches, ongSurchargePercent: model.ongSurchargePercent || null };
      usdRange = model.rangeUsd;
      break;
    case 'rangePlusSla':
      detail = { rangeAmount: convertRange(model.rangeUsd, cur), openEnded: !!model.openEnded, tranches: model.tranches, ongSurchargePercent: model.ongSurchargePercent, slaRange: convertRange(model.slaRangeUsd, cur) };
      usdRange = model.rangeUsd;
      break;
    default:
      return null;
  }

  return { ...base, ...detail, usdRange };
}

module.exports = { getPublicConfig, computeEstimate };
