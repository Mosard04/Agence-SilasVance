// Paiement réel via PayPal Orders v2 (REST direct, pas de SDK officiel Node
// léger pour ce cas d'usage simple — même choix qu'ailleurs dans ce projet pour
// les API de plateformes tierces, voir lib/metaAds.js). Flux en 2 temps :
// créer une commande -> le client l'approuve sur paypal.com -> on la capture
// nous-mêmes côté serveur (jamais faire confiance à une simple redirection
// client comme preuve de paiement, voir routes/invoices.js).
const secretsStore = require('../secretsStore');

// Sandbox par défaut tant que l'admin n'a pas explicitement indiqué être en
// production — jamais l'inverse (un oubli ne doit jamais faire basculer en
// argent réel par accident).
const BASE_URL = { sandbox: 'https://api-m.sandbox.paypal.com', live: 'https://api-m.paypal.com' };

class PayPalApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'PayPalApiError';
    this.details = details;
  }
}

async function isConfigured() {
  const [id, secret] = await Promise.all([secretsStore.get('paypal_client_id'), secretsStore.get('paypal_client_secret')]);
  return !!(id && secret);
}

async function getMode() {
  return (await secretsStore.get('paypal_mode')) === 'live' ? 'live' : 'sandbox';
}

async function getAccessToken() {
  const [clientId, clientSecret, mode] = await Promise.all([
    secretsStore.get('paypal_client_id'), secretsStore.get('paypal_client_secret'), getMode(),
  ]);
  if (!clientId || !clientSecret) {
    const err = new Error('paypal_not_configured');
    err.code = 'paypal_not_configured';
    throw err;
  }
  const res = await fetch(`${BASE_URL[mode]}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new PayPalApiError(body.error_description || 'Erreur authentification PayPal', body);
  return { token: body.access_token, mode };
}

// Montant exact de la facture (source de vérité = notre base, jamais une
// valeur fournie par le client) — currency_code PayPal attend ISO 3 lettres majuscules.
async function createOrder({ invoiceId, amountUsd, currency, returnUrl, cancelUrl }) {
  const { token, mode } = await getAccessToken();
  const res = await fetch(`${BASE_URL[mode]}/v2/checkout/orders`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: String(invoiceId),
        amount: { currency_code: (currency || 'USD').toUpperCase(), value: amountUsd.toFixed(2) },
      }],
      application_context: { return_url: returnUrl, cancel_url: cancelUrl, user_action: 'PAY_NOW' },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new PayPalApiError(body.message || 'Erreur création commande PayPal', body);
  const approveLink = (body.links || []).find((l) => l.rel === 'approve');
  return { reference: body.id, approveUrl: approveLink ? approveLink.href : null };
}

// Capture = le VRAI encaissement — tant que ce n'est pas appelé (et confirmé
// COMPLETED), aucun argent n'a changé de mains, même si le client a "approuvé".
async function captureOrder(orderId) {
  const { token, mode } = await getAccessToken();
  const res = await fetch(`${BASE_URL[mode]}/v2/checkout/orders/${orderId}/capture`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new PayPalApiError(body.message || 'Erreur capture PayPal', body);
  return body; // body.status === 'COMPLETED' si réussi
}

module.exports = { isConfigured, getMode, createOrder, captureOrder, PayPalApiError };
