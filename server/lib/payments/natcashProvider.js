// Paiement réel via Natcash (mobile money Natcom, Haïti) — REST direct, aucun
// SDK Node officiel, Natcom ne publie aucune documentation publique (accès
// réservé aux commerçants déjà onboardés). Cette implémentation est reconstruite
// à partir du code source RÉEL d'un SDK PHP communautaire non-officiel
// (github.com/midsonlajeanty/php-natcash-sdk, src/Core/Core.php,
// src/Core/Constants.php, src/PaymentRequest.php, src/Config.php,
// src/PaymentResponse.php, src/Core/ResponseStatus.php, src/TransactionDetails.php
// — lu ligne par ligne, pas deviné) : UNE SEULE source, pas de documentation
// officielle Natcom pour recouper. Le flux de création de paiement (makePayment)
// est assez concret pour être fiable. Le flux de vérification de transaction
// (checkTransaction / TransactionDetails) porte des traces évidentes de
// copier-coller depuis le SDK MonCash du même auteur (commentaires qui parlent
// de "Moncash", champ "payer" au lieu de "toPhone"...) — donc moins fiable.
// À VALIDER avec Natcom (vraies clés commerçant + leur vraie documentation)
// avant toute mise en production réelle.
const crypto = require('crypto');
const secretsStore = require('../secretsStore');

const BASE_URL = {
  sandbox: 'https://testmerchantpay.natcom.com.ht/api/online-payment/',
  live: 'https://merchantpay.natcom.com.ht/api/online-payment/',
};
const PAYMENT_URI = 'credential';
const TRANSACTION_DETAILS_URI = 'merchant/checkTransaction';

class NatcashApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'NatcashApiError';
    this.details = details;
  }
}

async function getCreds() {
  const [privateKey, partnerCode, functionCode, username, password, callbackUrl, mode] = await Promise.all([
    secretsStore.get('natcash_private_key'), secretsStore.get('natcash_partner_code'),
    secretsStore.get('natcash_function_code'), secretsStore.get('natcash_username'),
    secretsStore.get('natcash_password'), secretsStore.get('natcash_callback_url'),
    secretsStore.get('natcash_mode'),
  ]);
  return { privateKey, partnerCode, functionCode, username, password, callbackUrl, mode: mode === 'live' ? 'live' : 'sandbox' };
}

async function isConfigured() {
  const c = await getCreds();
  return !!(c.privateKey && c.partnerCode && c.functionCode && c.username && c.password && c.callbackUrl);
}

async function getMode() {
  return (await getCreds()).mode;
}

// accessKey : clé dérivée PAR REQUÊTE (jamais réutilisée) = sha256(privateKey + requestId).
function accessKeyFor(privateKey, requestId) {
  return crypto.createHash('sha256').update(privateKey + requestId).digest('hex');
}

// Signature de paiement = hmac-sha256(accessKey+partnerCode+username+password+timestamp+requestId+orderNumber+amount, clé=privateKey)
function paymentSignature(creds, { timestamp, requestId, orderNumber, amount }) {
  const accessKey = accessKeyFor(creds.privateKey, requestId);
  const message = accessKey + creds.partnerCode + creds.username + creds.password + timestamp + requestId + orderNumber + amount;
  return crypto.createHmac('sha256', creds.privateKey).update(message).digest('hex');
}

// Signature de vérification de transaction = hmac-sha256(accessKey+partnerCode+username+password+orderNumber+requestId, clé=privateKey)
function transactionSignature(creds, { requestId, orderNumber }) {
  const accessKey = accessKeyFor(creds.privateKey, requestId);
  const message = accessKey + creds.partnerCode + creds.username + creds.password + orderNumber + requestId;
  return crypto.createHmac('sha256', creds.privateKey).update(message).digest('hex');
}

// orderNumber = l'id que NOUS choisissons (id de facture ou de recharge wallet,
// préfixé pour éviter toute collision entre les deux usages), amountHtg en
// Gourdes (Natcash, comme MonCash, ne traite qu'en HTG).
async function createPayment({ orderNumber, amountHtg }) {
  const creds = await getCreds();
  if (!(await isConfigured())) {
    const err = new Error('natcash_not_configured');
    err.code = 'natcash_not_configured';
    throw err;
  }
  const requestId = crypto.randomUUID();
  const timestamp = Math.floor(Date.now() / 1000);
  const amount = Number(amountHtg);
  const signature = paymentSignature(creds, { timestamp, requestId, orderNumber, amount });

  const body = {
    partnerCode: creds.partnerCode, username: creds.username, password: creds.password,
    callbackUrl: creds.callbackUrl, enableFee: true, language: 'fr',
    orderNumber, amount, timestamp, requestId, skipPhoneInput: false,
    signature,
  };

  const res = await fetch(`${BASE_URL[creds.mode]}${PAYMENT_URI}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status !== 0 || !json.data || !json.data.url) {
    throw new NatcashApiError(json.message || 'Erreur création paiement Natcash', json);
  }
  return { reference: orderNumber, redirectUrl: json.data.url };
}

// Vérification a posteriori — jamais de confiance dans le simple retour de
// redirection (même principe que MonCash/PayPal ci-dessus). ATTENTION : le
// mapping exact du champ de succès (responseCode === 1) est la partie la
// moins corroborée de cette intégration (voir commentaire en tête de fichier).
async function verifyPaymentByOrderId(orderNumber) {
  const creds = await getCreds();
  const requestId = crypto.randomUUID();
  const signature = transactionSignature(creds, { requestId, orderNumber });
  const body = { requestId, username: creds.username, password: creds.password, partnerCode: creds.partnerCode, orderNumber, signature };

  const res = await fetch(`${BASE_URL[creds.mode]}${TRANSACTION_DETAILS_URI}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status !== 0 || !json.data) {
    throw new NatcashApiError(json.message || 'Erreur vérification paiement Natcash', json);
  }
  const d = json.data;
  return { successful: Number(d.responseCode) === 1, transactionId: d.transId, raw: d };
}

module.exports = { isConfigured, getMode, createPayment, verifyPaymentByOrderId, NatcashApiError };
