// Configurateur de devis — grille de prix en dur, alignée sur les tarifs déjà
// publiés sur site/pricing.html (Marketing 200/450, IA & CRM 250/500, Dev à
// partir de 300$). Le CALCUL de l'estimation vit uniquement ici, côté serveur —
// routes/quotes.js ne fait jamais confiance à un prix envoyé par le navigateur,
// il ne fait que recevoir les clés choisies (département/forfait/options) et
// recalcule lui-même le total, exactement comme pour les factures/paiements.
const CONFIG = {
  marketing: {
    label: { fr: 'Marketing', en: 'Marketing', es: 'Marketing' },
    billingPeriod: 'monthly',
    tiers: {
      essentiel: { label: { fr: 'Essentiel', en: 'Essential', es: 'Esencial' }, priceUsd: 200 },
      croissance: { label: { fr: 'Croissance', en: 'Growth', es: 'Crecimiento' }, priceUsd: 450 },
    },
    addons: {
      extra_channel: { label: { fr: 'Canal publicitaire supplémentaire', en: 'Extra ad channel', es: 'Canal publicitario adicional' }, priceUsd: 100 },
      extra_landing: { label: { fr: 'Tunnel de vente supplémentaire', en: 'Extra sales funnel', es: 'Embudo de ventas adicional' }, priceUsd: 50 },
      influencers: { label: { fr: "Réseau d'influenceurs locaux", en: 'Local influencer network', es: 'Red de influencers locales' }, priceUsd: 80 },
    },
  },
  automation: {
    label: { fr: 'Automatisation IA & CRM', en: 'AI Automation & CRM', es: 'Automatización IA & CRM' },
    billingPeriod: 'monthly',
    tiers: {
      essentiel: { label: { fr: 'Essentiel', en: 'Essential', es: 'Esencial' }, priceUsd: 250 },
      croissance: { label: { fr: 'Croissance', en: 'Growth', es: 'Crecimiento' }, priceUsd: 500 },
    },
    addons: {
      extra_agent: { label: { fr: 'Agent IA supplémentaire', en: 'Extra AI agent', es: 'Agente IA adicional' }, priceUsd: 120 },
      extra_workflow: { label: { fr: 'Flux automatisé supplémentaire', en: 'Extra automated workflow', es: 'Flujo automatizado adicional' }, priceUsd: 60 },
      whatsapp: { label: { fr: 'Chatbot WhatsApp dédié', en: 'Dedicated WhatsApp chatbot', es: 'Chatbot de WhatsApp dedicado' }, priceUsd: 90 },
    },
  },
  dev: {
    label: { fr: 'Développement Web/App & No-Code', en: 'Web/App & No-Code Development', es: 'Desarrollo Web/App & No-Code' },
    billingPeriod: 'once',
    tiers: {
      vitrine: { label: { fr: 'Site vitrine', en: 'Showcase website', es: 'Sitio web' }, priceMinUsd: 300, priceMaxUsd: 600 },
      app: { label: { fr: 'Application / portail sur-mesure', en: 'Custom app / portal', es: 'Aplicación / portal a medida' }, priceMinUsd: 800, priceMaxUsd: 3000 },
    },
    addons: {
      extra_page: { label: { fr: 'Page supplémentaire', en: 'Extra page', es: 'Página adicional' }, priceUsd: 50 },
      nocode_automation: { label: { fr: 'Automatisation No-Code (Make.com, Airtable)', en: 'No-Code automation (Make.com, Airtable)', es: 'Automatización No-Code (Make.com, Airtable)' }, priceUsd: 150 },
      api_integration: { label: { fr: 'Intégration API (CRM, paiement, calendrier)', en: 'API integration (CRM, payment, calendar)', es: 'Integración API (CRM, pago, calendario)' }, priceUsd: 200 },
    },
  },
};

// Vue publique — jamais besoin de dupliquer cette grille côté front, la page
// la récupère en direct (GET /api/quotes/config).
function getPublicConfig() {
  return CONFIG;
}

// Recalcule TOUJOURS le total ici, à partir des clés seules — ignore
// complètement tout prix que le client aurait pu envoyer.
function computeEstimate(departmentKey, tierKey, addonKeys) {
  const department = CONFIG[departmentKey];
  if (!department) return null;
  const tier = department.tiers[tierKey];
  if (!tier) return null;

  const baseMin = tier.priceMinUsd != null ? tier.priceMinUsd : tier.priceUsd;
  const baseMax = tier.priceMaxUsd != null ? tier.priceMaxUsd : tier.priceUsd;
  if (baseMin == null || baseMax == null) return null;

  const uniqueAddonKeys = [...new Set(Array.isArray(addonKeys) ? addonKeys : [])].filter(k => department.addons[k]);
  const addonsSum = uniqueAddonKeys.reduce((sum, k) => sum + department.addons[k].priceUsd, 0);

  return {
    minUsd: Math.round((baseMin + addonsSum) * 100) / 100,
    maxUsd: Math.round((baseMax + addonsSum) * 100) / 100,
    billingPeriod: department.billingPeriod,
    addonKeys: uniqueAddonKeys,
  };
}

module.exports = { getPublicConfig, computeEstimate };
