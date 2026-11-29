// Paiement réel via MonCash (Digicel, mobile money haïtien) — REST direct,
// endpoints confirmés par recoupement de plusieurs sources indépendantes
// (documentation officielle PDF Digicel + wrappers PHP/Node/Python open source
// — aucun SDK Node officiel mûr pour ce fournisseur, donc appel direct comme
// pour PayPal ci-dessus).
//
// Flux : créer un paiement -> rediriger le client vers la page MonCash hébergée
// -> MonCash redirige le client de retour -> on VÉRIFIE nous-mêmes côté serveur
// via RetrieveOrderPayment avant de marquer la facture payée (aucune confiance
// dans le simple retour de redirection, même principe que la capture PayPal).
//
// Devise : MonCash traite en Gourdes haïtiennes (HTG) — une facture en USD doit
// être convertie avant l'appel (voir routes/invoices.js, pas la responsabilité
// de ce module qui ne fait qu'appeler l'API avec le montant qu'on lui donne).
const secretsStore = require('../secretsStore');

const BASE_URL = { sandbox: 'https://sandbox.moncashbutton.digicelgroup.com', live: 'https://moncashbutton.digicelgroup.com' };

class MonCashApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'MonCashApiError';
    this.details = details;
  }
}

async function isConfigured() {
  const [id, secret] = await Promise.all([secretsStore.get('moncash_client_id'), secretsStore.get('moncash_client_secret')]);
  return !!(id && secret);
}

async function getMode() {
  return (await secretsStore.get('moncash_mode')) === 'live' ? 'live' : 'sandbox';
}

async function getAccessToken() {
  const [clientId, clientSecret, mode] = await Promise.all([
    secretsStore.get('moncash_client_id'), secretsStore.get('moncash_client_secret'), getMode(),
  ]);
  if (!clientId || !clientSecret) {
    const err = new Error('moncash_not_configured');
    err.code = 'moncash_not_configured';
    throw err;
  }
  const res = await fetch(`${BASE_URL[mode]}/Api/oauth/token`, {
    method: 'POST',
    headers: {
      'Authorization': 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
    },
    body: 'scope=read,write&grant_type=client_credentials',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new MonCashApiError(body.error_description || 'Erreur authentification MonCash', body);
  return { token: body.access_token, mode };
}

// orderId = l'identifiant QUE NOUS choisissons (on utilise l'id de facture —
// MonCash s'en sert juste pour relier son paiement à notre référence), amountHtg
// en Gourdes, nombre entier attendu par l'API.
async function createPayment({ invoiceId, amountHtg }) {
  const { token, mode } = await getAccessToken();
  const res = await fetch(`${BASE_URL[mode]}/Api/v1/CreatePayment`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ amount: Math.round(amountHtg), orderId: String(invoiceId) }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.payment_token) throw new MonCashApiError(body.message || 'Erreur création paiement MonCash', body);
  const redirectUrl = `${BASE_URL[mode]}/Moncash-middleware/Payment/Redirect?token=${body.payment_token.token}`;
  return { reference: String(invoiceId), redirectUrl };
}

// Vérification a posteriori — message === 'successful' est la SEULE preuve de
// paiement reconnue, jamais déduite du simple fait que le client soit "revenu"
// sur le site après la redirection.
async function verifyPaymentByOrderId(orderId) {
  const { token, mode } = await getAccessToken();
  const res = await fetch(`${BASE_URL[mode]}/Api/v1/RetrieveOrderPayment`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ orderId: String(orderId) }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new MonCashApiError(body.message || 'Erreur vérification paiement MonCash', body);
  const payment = body.payment || body;
  return { successful: payment.message === 'successful', transactionId: payment.transaction_id, raw: payment };
}

module.exports = { isConfigured, getMode, createPayment, verifyPaymentByOrderId, MonCashApiError };
