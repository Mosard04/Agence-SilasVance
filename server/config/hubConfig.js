// ============================================================================
//  Zile Creator Hub — CONFIGURATION CENTRALE
//  Pour changer un prix ou une limite, modifie UNIQUEMENT ce fichier :
//  le serveur, la page /hub.html et la section du site vitrine suivent.
//
//  Cherche tous les points à remplir à la main avec :
//     grep -rn "TODO-MANUEL" server site
// ============================================================================

const PLANS = {
  free: {
    rank: 0, label: 'Découverte', price: 0, scriptsPerDay: 1,
    features: ['1 script par jour', 'Téléprompteur', 'Assets de base', 'Neuro-Score'],
  },
  starter: {
    rank: 1, label: 'Starter', price: 5, scriptsPerDay: 5,
    features: ['5 scripts par jour', 'Assets de montage Starter', 'Historique du Neuro-Score'],
  },
  crea: {
    rank: 2, label: 'Créateur', price: 14.95, scriptsPerDay: null, // null = illimité
    features: ['Scripts illimités', 'Tous les assets', 'Rapport trimestriel complet', 'Candidature aux missions'],
  },
  pro: {
    rank: 3, label: 'Pro', price: 19.97, scriptsPerDay: null,
    features: ['Tout Créateur', 'Accès prioritaire aux missions', 'Badge vérifié', 'Statistiques partenaires'],
  },
};

// TODO-MANUEL (paiement) : crée un lien de paiement par palier chez ton prestataire
// (Stripe Payment Links, PayPal, MonCash…) et colle chaque URL dans server/.env :
//   PAY_LINK_STARTER=https://...   PAY_LINK_CREA=https://...   PAY_LINK_PRO=https://...
// Tant qu'un lien est vide, le bouton devient « Demander ce palier » (activation manuelle par l'admin).
const PAY_LINKS = {
  starter: process.env.PAY_LINK_STARTER || '',
  crea: process.env.PAY_LINK_CREA || '',
  pro: process.env.PAY_LINK_PRO || '',
};

const PLAN_KEYS = Object.keys(PLANS);

// Version publique (sans rien de secret) pour /api/hub/plans
function publicPlans() {
  return PLAN_KEYS.map(k => ({
    key: k, label: PLANS[k].label, price: PLANS[k].price, features: PLANS[k].features,
    scriptsPerDay: PLANS[k].scriptsPerDay, payLink: PAY_LINKS[k] || null,
  }));
}

module.exports = {
  PLANS, PLAN_KEYS, PAY_LINKS, publicPlans,
  CURRENCY: 'USD',

  // TODO-MANUEL (IA) : clé API pour des scripts générés par vraie IA. Dans server/.env :
  //   ANTHROPIC_API_KEY=sk-ant-...   (jamais dans le code, jamais côté navigateur)
  // Puis remplace le corps de generateScript() dans routes/hub.js.
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',

  // TODO-MANUEL (contact) : adresse affichée aux créateurs pour litiges et questions.
  SUPPORT_EMAIL: process.env.SUPPORT_EMAIL || 'contact@zilegroup.com',
};
