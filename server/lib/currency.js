// Taux de change — JAMAIS codés en dur dans une page ou un prompt (voir
// MODELE_TARIFAIRE_15_MODELES.md, section "Devises & taux de référence [CORRIGÉ]").
// Configurables via variables d'environnement, avec une révision trimestrielle
// obligatoire pour les DEUX devises (pas seulement HTG, contrairement à la version
// initiale du prompt). Même principe déjà utilisé pour HTG_PER_USD dans
// routes/wallet.js, routes/hub.js, routes/donations.js, routes/escrow.js — ce
// module centralise pour que le nouveau configurateur de devis ne duplique pas
// encore une 5e copie du même taux par défaut.

function getRates() {
  return {
    // Révision trimestrielle du 2026-12 : 1 USD = 132,01 HTG, 1 EUR = 143,27 HTG
    // (taux EUR/HTG donné directement par l'agence plutôt que dérivé — on en
    // retrouve l'équivalent EUR/USD : 132,01/143,27 ≈ 0,9214).
    htgPerUsd: Number(process.env.HTG_PER_USD) || 132.01,
    eurPerUsd: Number(process.env.EUR_PER_USD) || 0.9214,
    // Date à laquelle CES valeurs ont été vérifiées pour la dernière fois — purement
    // informatif pour l'admin, pas utilisé dans un calcul. Mets à jour cette variable
    // (ou les taux ci-dessus) à chaque révision trimestrielle.
    lastVerifiedAt: process.env.RATES_LAST_VERIFIED_AT || null,
  };
}

// USD -> devise cible. 'usd' est toujours l'identité (tous les prix de base du
// projet sont en USD, voir config/pricingModels.js).
function convertFromUsd(amountUsd, currency) {
  const rates = getRates();
  if (currency === 'htg') return amountUsd * rates.htgPerUsd;
  if (currency === 'eur') return amountUsd * rates.eurPerUsd;
  return amountUsd;
}

const CURRENCIES = ['usd', 'htg', 'eur'];

module.exports = { getRates, convertFromUsd, CURRENCIES };
