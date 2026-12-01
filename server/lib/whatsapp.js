// WhatsApp Business Cloud API (Meta) — endpoints et formats vérifiés contre la
// documentation officielle (developers.facebook.com/docs/whatsapp/cloud-api),
// jamais devinés :
//   - Envoi : POST https://graph.facebook.com/v{version}/{phoneNumberId}/messages
//     body { messaging_product:'whatsapp', to, type:'text', text:{body} }
//   - Vérification webhook GET : hub.mode/hub.verify_token/hub.challenge
//   - Signature webhook POST : en-tête X-Hub-Signature-256 = 'sha256=' + HMAC-SHA256(corps brut, app secret)
const crypto = require('crypto');
const secretsStore = require('./secretsStore');

const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v21.0';
const GRAPH_BASE = 'https://graph.facebook.com';

class WhatsAppApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'WhatsAppApiError';
    this.details = details;
  }
}

async function getCreds() {
  const [accessToken, phoneNumberId, verifyToken, appSecret] = await Promise.all([
    secretsStore.get('whatsapp_access_token'), secretsStore.get('whatsapp_phone_number_id'),
    secretsStore.get('whatsapp_verify_token'), secretsStore.get('whatsapp_app_secret'),
  ]);
  return { accessToken, phoneNumberId, verifyToken, appSecret };
}

async function isConfigured() {
  const c = await getCreds();
  return !!(c.accessToken && c.phoneNumberId);
}

// to : numéro E.164 SANS "+" (format attendu par l'API, ex: "50912345678").
async function sendTextMessage({ to, body }) {
  const { accessToken, phoneNumberId } = await getCreds();
  if (!accessToken || !phoneNumberId) {
    const err = new Error('whatsapp_not_configured');
    err.code = 'whatsapp_not_configured';
    throw err;
  }
  const res = await fetch(`${GRAPH_BASE}/${API_VERSION}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new WhatsAppApiError((json.error && json.error.message) || 'Erreur API WhatsApp', json);
  // messages[0].id = l'identifiant wamid... renvoyé par Meta pour CE message précis.
  return { waMessageId: json.messages && json.messages[0] && json.messages[0].id, raw: json };
}

// Challenge de vérification Meta (appelé une seule fois, quand l'admin colle
// l'URL du webhook dans le tableau de bord développeur Meta).
async function verifyWebhookChallenge({ mode, verifyToken, challenge }) {
  const creds = await getCreds();
  if (mode === 'subscribe' && creds.verifyToken && verifyToken === creds.verifyToken) return challenge;
  return null;
}

// Signature du corps BRUT (avant JSON.parse) — jamais faire confiance à un
// webhook qui ne la fournit pas ou dont elle ne correspond pas.
async function isValidSignature(rawBody, signatureHeader) {
  const { appSecret } = await getCreds();
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(signatureHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { isConfigured, sendTextMessage, verifyWebhookChallenge, isValidSignature, WhatsAppApiError };
