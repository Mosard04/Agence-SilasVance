// Les 15 modèles de facturation exclusifs — version corrigée, voir
// MODELE_TARIFAIRE_15_MODELES.md pour le détail de chaque correction appliquée
// par rapport au prompt directeur original. Données UNIQUEMENT ici — le calcul
// vit dans lib/quoteConfigurator.js (jamais confiance à un prix envoyé par le
// navigateur), la conversion de devise vit dans lib/currency.js.
//
// "priceHaitiUsd"/"priceIntlUsd" : deux prix de BASE en USD (pas deux devises).
// Le choix de zone (Haïti/Amérique du Nord & Diaspora/Europe) détermine LEQUEL
// des deux est utilisé, puis lib/currency.js convertit vers la devise d'affichage
// (HTG pour la zone Haïti, USD pour Amérique du Nord, EUR pour l'Europe).
const ONGLETS = {
  1: { label: 'Marketing & Recrutement', poles: ['Marketing Digital', 'Marketing de Recrutement'] },
  2: { label: 'Automatisations IA & CRM', poles: ['Automatisation IA & CRM'] },
  3: { label: 'Développement Code & No-Code', poles: ['Développement Code & No-Code'] },
};

const MODELS = {
  M1: {
    key: 'M1', onglet: 1, pole: 'Marketing Digital', name: 'Abonnement mensuel fixe (Retainer)',
    sectors: 'PME, cliniques, écoles, restaurants',
    pricingType: 'tiered', billingPeriod: 'monthly',
    tiers: [
      { key: 'starter', label: 'Starter', priceHaitiUsd: 300, priceIntlUsd: 500 },
      { key: 'croissance', label: 'Croissance', priceHaitiUsd: 650, priceIntlUsd: 1100 },
      { key: 'performance', label: 'Performance', priceHaitiUsd: 1200, priceIntlUsd: 2200 },
      { key: 'sur_mesure', label: 'Sur-mesure', rangeUsd: [3500, 8000], openEnded: true },
    ],
    paymentTerms: "Engagement 3 mois, 100% d'avance + Onboarding 100-250$",
  },
  M2: {
    key: 'M2', onglet: 1, pole: 'Marketing Digital', name: 'Frais fixes + % Budget Pub',
    sectors: 'E-commerce, vente au détail',
    pricingType: 'fixedPlusPercent', billingPeriod: 'monthly',
    fixed: { priceHaitiUsd: 300, priceIntlUsd: 500 },
    percentRange: [15, 20], percentOf: 'budget publicitaire géré (payé séparément par le client)',
    paymentTerms: "Frais fixe payé d'avance, pourcentage facturé mensuellement sur le budget réellement géré",
  },
  M3: {
    key: 'M3', onglet: 1, pole: 'Marketing Digital', name: 'Paiement à la performance',
    sectors: 'Immobilier, concessionnaires auto, services haut de gamme',
    pricingType: 'performance', billingPeriod: 'once',
    setupRangeUsd: [300, 800],
    perLeadRangeUsd: [10, 15],
    commissionPercentRange: [2, 10],
    // Position prudente EN ATTENTE DE VALIDATION JURIDIQUE (pas une décision
    // business finale) : la commission % sur vente chevauche le métier réglementé
    // d'agent immobilier dans la plupart des juridictions — tant qu'un juriste n'a
    // pas confirmé le cadre légal haïtien, l'immobilier reste limité au lead-fee
    // seul. Voir MODELE_TARIFAIRE_15_MODELES.md, M3 — configurable ici si la
    // réponse juridique change cette position.
    commissionAllowedFor: ['concessionnaires auto', 'services haut de gamme'],
    realEstateLeadFeeOnly: true,
    paymentTerms: 'Setup payé d\'avance, puis facturation au lead qualifié (tous secteurs) ou en commission plafonnée par deal (hors immobilier)',
  },
  M4: {
    key: 'M4', onglet: 1, pole: 'Marketing Digital', name: 'Campagne ponctuelle (One-shot) & ONG',
    sectors: 'Événementiel, lancements — et ONG/organismes internationaux (variante institutionnelle)',
    pricingType: 'oneShotOrInstitutional', billingPeriod: 'once',
    base: { exampleUsd: 1200, split: '50/50' },
    institutional: {
      rangeLocalUsd: [1000, 3000], rangeIntlUsd: [3000, 12000], openEnded: true,
      tranches: '30-40% / 30% / 30-40%', surchargePercent: 10,
      requires: ['NIF', 'patente', 'quitus'],
    },
    paymentTerms: "Structure de base 50/50 ; variante ONG en tranches avec majoration fiscale +10%",
  },
  M5: {
    key: 'M5', onglet: 1, pole: 'Marketing de Recrutement', name: 'Campagne de recrutement au forfait',
    sectors: 'Hôtellerie, restauration, commerces',
    pricingType: 'fixed', billingPeriod: 'once',
    priceHaitiUsd: 500, priceIntlUsd: 1200,
    duration: '3 semaines',
    // Correction appliquée : acompte fixé (était "50-100%", une fourchette trop
    // vague pour une règle "non négociable") — voir MODELE_TARIFAIRE_15_MODELES.md.
    paymentTerms: '50% à la signature + 50% à la diffusion de la campagne',
  },
  M6: {
    key: 'M6', onglet: 1, pole: 'Marketing de Recrutement', name: 'Coût par candidat qualifié (Lead RH)',
    sectors: 'Transport (CDL), BTP, profils rares',
    pricingType: 'performance', billingPeriod: 'once',
    setupUsd: 350,
    perProfileRangeUsd: [15, 50], perProfileExampleUsd: 30,
    scoringThreshold: 80,
    // Honnêteté technique ajoutée : le scoring est humain aujourd'hui, pas automatisé.
    scoringMethod: 'manuel (grille de critères) — scoring automatique par IA non construit, voir TODO_ECOSYSTEM.md',
    paymentTerms: "Setup payé d'avance + facturation par profil vérifié livré",
  },
  M7: {
    key: 'M7', onglet: 1, pole: 'Marketing de Recrutement', name: 'Recrutement complet à la commission',
    sectors: 'ONG internationales, santé, finance (cadres)',
    pricingType: 'commissionOnSalary', billingPeriod: 'once',
    commissionPercentRange: [10, 20], commissionExamplePercent: 15,
    basis: 'salaire annuel brut',
    deposit: '30% à la signature / 70% à l\'embauche',
    guaranteeDaysRange: [30, 60],
    paymentTerms: 'Acompte 30% signature / 70% embauche, garantie de remplacement 30-60 jours (conditions à préciser par contrat)',
  },
  M8: {
    key: 'M8', onglet: 2, pole: 'Automatisation IA & CRM', name: 'Setup Unique + Maintenance',
    sectors: 'PME, cliniques, cabinets, écoles, immobilier',
    pricingType: 'setupPlusMaintenance', billingPeriod: 'mixed',
    setup: { priceHaitiUsd: 750, priceIntlUsd: 2000, split: '50/50' },
    maintenance: { priceHaitiUsd: 150, priceIntlUsd: 400, period: 'monthly' },
  },
  M9: {
    key: 'M9', onglet: 2, pole: 'Automatisation IA & CRM', name: 'Licence Clé en Main (SaaS-in-a-Box)',
    sectors: 'Commerces, salons, restaurants',
    pricingType: 'setupPlusMaintenance', billingPeriod: 'mixed',
    setup: { priceUsd: 250 },
    maintenance: { priceHaitiUsd: 200, priceIntlUsd: 497, period: 'monthly' },
    paymentTerms: '100% du démarrage + 1er mois payés d\'avance',
  },
  M10: {
    key: 'M10', onglet: 2, pole: 'Automatisation IA & CRM', name: 'Hybride IA + Commission relances',
    sectors: 'E-commerce, auto, cliniques esthétiques',
    pricingType: 'setupPlusCommission', billingPeriod: 'mixed',
    setupUsd: 500,
    commissionPercentRange: [10, 15], commissionOf: 'CA généré par les relances IA',
    // Point de vigilance ajouté (pas une correction chiffrée) : définir contractuellement
    // la fenêtre d'attribution (ex. vente dans les 48h après une relance = attribuée à l'IA)
    // avant de facturer la première commission — voir MODELE_TARIFAIRE_15_MODELES.md.
    attributionNote: "Fenêtre d'attribution à définir par contrat avant la première facturation",
  },
  M11: {
    key: 'M11', onglet: 2, pole: 'Automatisation IA & CRM', name: 'Projet Sur-Mesure IA/CRM',
    sectors: 'ONG, finance, hôpitaux, grandes entreprises',
    pricingType: 'range', billingPeriod: 'once',
    rangeUsd: [5000, 15000], openEnded: true,
    tranches: '40% / 30% / 30%', ongSurchargePercent: 10,
  },
  M12: {
    key: 'M12', onglet: 3, pole: 'Développement Code & No-Code', name: 'Forfait Clé en Main (No-Code Rapide)',
    sectors: 'PME, restaurants, cliniques, événements',
    pricingType: 'setupPlusMaintenance', billingPeriod: 'mixed',
    setup: { priceHaitiUsd: 600, priceIntlUsd: 1500, split: '50/50' },
    maintenance: { priceHaitiUsd: 75, priceIntlUsd: 150, period: 'monthly', optional: true },
  },
  M13: {
    key: 'M13', onglet: 3, pole: 'Développement Code & No-Code', name: 'E-Commerce / Portail + Maintenance',
    sectors: 'Boutiques, écoles en ligne, immobilier',
    pricingType: 'setupPlusMaintenance', billingPeriod: 'mixed',
    setup: { priceHaitiUsd: 1500, priceIntlUsd: 3500, tranches: '40% / 30% / 30%' },
    maintenance: { priceHaitiUsd: 150, priceIntlUsd: 350, period: 'monthly' },
  },
  M14: {
    key: 'M14', onglet: 3, pole: 'Développement Code & No-Code', name: 'MVP / Application SaaS',
    sectors: 'Startups, diaspora tech',
    pricingType: 'range', billingPeriod: 'once',
    rangeUsd: [4000, 8000],
    tranches: '40% / 30% / 30% (par sprints)',
  },
  M15: {
    key: 'M15', onglet: 3, pole: 'Développement Code & No-Code', name: 'Architecture Sur-Mesure (Code Pur)',
    sectors: 'ONG, microfinance, hôpitaux, grandes entreprises',
    pricingType: 'rangePlusSla', billingPeriod: 'once',
    rangeUsd: [10000, 25000], openEnded: true,
    tranches: '40% / 30% / 30%', ongSurchargePercent: 10,
    slaRangeUsd: [800, 2000], slaPeriod: 'monthly',
  },
};

function listOnglets() {
  return ONGLETS;
}

function listModels() {
  return MODELS;
}

function getModel(key) {
  return MODELS[key] || null;
}

module.exports = { listOnglets, listModels, getModel };
