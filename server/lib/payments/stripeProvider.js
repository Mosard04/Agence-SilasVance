// Paiement réel via Stripe Checkout (page hébergée) — SDK officiel `stripe`,
// pas d'appel HTTP maison (contrairement à Meta/MonCash plus bas dans ce
// dossier, qui n'ont pas de SDK Node officiel mûr). Clé secrète + secret de
// webhook chiffrés via lib/secretsStore.js (même coffre-fort que le reste du
// projet), jamais en .env en clair au-delà du strict nécessaire au démarrage.
const Stripe = require('stripe');
const secretsStore = require('../secretsStore');

async function isConfigured() {
  return !!(await secretsStore.get('stripe_secret_key'));
}

async function getClient() {
  const key = await secretsStore.get('stripe_secret_key');
  if (!key) {
    const err = new Error('stripe_not_configured');
    err.code = 'stripe_not_configured';
    throw err;
  }
  return new Stripe(key);
}

// Session de paiement hébergée — montant exact fourni par l'appelant (source de
// vérité toujours une ligne en base — facture OU recharge de portefeuille,
// jamais un panier reconstruit côté client). Générique depuis l'ajout du
// portefeuille interne (voir lib/wallet.js) : `metadata` permet au webhook de
// distinguer un paiement de facture d'une recharge de portefeuille.
async function createCheckoutSession({ amountUsd, currency, productName, referenceId, metadata, successUrl, cancelUrl }) {
  const stripe = await getClient();
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    client_reference_id: referenceId != null ? String(referenceId) : undefined,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: (currency || 'usd').toLowerCase(),
        unit_amount: Math.round(amountUsd * 100), // Stripe attend des centimes
        product_data: { name: productName },
      },
    }],
    metadata,
    success_url: successUrl,
    cancel_url: cancelUrl,
  });
  return { reference: session.id, url: session.url };
}

// Vérifie la signature du webhook (jamais faire confiance à un payload brut
// non vérifié — n'importe qui pourrait POSTer un faux "paiement réussi" sinon).
async function constructWebhookEvent(rawBody, signatureHeader) {
  const stripe = await getClient();
  const webhookSecret = await secretsStore.get('stripe_webhook_secret');
  if (!webhookSecret) {
    const err = new Error('stripe_webhook_not_configured');
    err.code = 'stripe_webhook_not_configured';
    throw err;
  }
  return stripe.webhooks.constructEvent(rawBody, signatureHeader, webhookSecret);
}

module.exports = { isConfigured, createCheckoutSession, constructWebhookEvent };
