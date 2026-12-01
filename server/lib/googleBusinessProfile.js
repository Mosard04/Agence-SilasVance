// Google Business Profile — OAuth2 + avis (endpoints et formats vérifiés
// contre la documentation officielle developers.google.com, jamais devinés) :
//   - Autorisation : GET https://accounts.google.com/o/oauth2/v2/auth
//     (client_id, redirect_uri, response_type=code, scope, access_type=offline, prompt=consent)
//   - Échange de code / rafraîchissement : POST https://oauth2.googleapis.com/token
//   - Avis : GET https://mybusiness.googleapis.com/v4/{location}/reviews
//   - Réponse à un avis : PUT https://mybusiness.googleapis.com/v4/{review}/reply  body {comment}
//   - Scope requis : https://www.googleapis.com/auth/business.manage
const vault = require('./vault');
const secretsStore = require('./secretsStore');
const db = require('../db');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MYBUSINESS_BASE = 'https://mybusiness.googleapis.com/v4';
const SCOPE = 'https://www.googleapis.com/auth/business.manage';

class GbpApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'GbpApiError';
    this.details = details;
  }
}

async function isConfigured() {
  const [id, secret] = await Promise.all([secretsStore.get('google_oauth_client_id'), secretsStore.get('google_oauth_client_secret')]);
  return !!(id && secret);
}

async function getOAuthCreds() {
  const [clientId, clientSecret] = await Promise.all([secretsStore.get('google_oauth_client_id'), secretsStore.get('google_oauth_client_secret')]);
  if (!clientId || !clientSecret) {
    const err = new Error('gbp_not_configured');
    err.code = 'gbp_not_configured';
    throw err;
  }
  return { clientId, clientSecret };
}

// state : jeton anti-CSRF propre à CETTE tentative de connexion, vérifié au retour.
function buildAuthUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
    scope: SCOPE, access_type: 'offline', prompt: 'consent', state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

async function getAuthUrl(redirectUri, state) {
  const { clientId } = await getOAuthCreds();
  return buildAuthUrl({ clientId, redirectUri, state });
}

async function exchangeCodeForTokens(code, redirectUri) {
  const { clientId, clientSecret } = await getOAuthCreds();
  const res = await fetch(TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GbpApiError(json.error_description || 'Erreur échange de code Google', json);
  return json; // { access_token, refresh_token, expires_in, ... }
}

async function refreshAccessToken(refreshToken) {
  const { clientId, clientSecret } = await getOAuthCreds();
  const res = await fetch(TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GbpApiError(json.error_description || 'Erreur rafraîchissement token Google', json);
  return json.access_token;
}

// Un access_token frais pour CETTE connexion — déchiffre son refresh_token
// propre (chaque connexion a le sien, voir migrations/039_google_business_profile.sql).
async function getAccessTokenForConnection(connection) {
  const refreshToken = vault.decrypt(connection.refresh_token_enc);
  return refreshAccessToken(refreshToken);
}

async function listReviews(accessToken, locationName) {
  const res = await fetch(`${MYBUSINESS_BASE}/${locationName}/reviews`, {
    headers: { 'Authorization': `Bearer ${accessToken}` },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GbpApiError((json.error && json.error.message) || 'Erreur récupération avis Google', json);
  return json.reviews || [];
}

async function replyToReview(accessToken, reviewName, comment) {
  const res = await fetch(`${MYBUSINESS_BASE}/${reviewName}/reply`, {
    method: 'PUT', headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ comment }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GbpApiError((json.error && json.error.message) || 'Erreur réponse avis Google', json);
  return json;
}

// Synchronise les avis d'une connexion en base locale (cache) — jamais appelé
// à chaque affichage, seulement sur demande admin ou par une tâche planifiée future.
async function syncReviews(connectionId) {
  const connection = (await db.query('SELECT * FROM gbp_connections WHERE id = $1', [connectionId])).rows[0];
  if (!connection) throw new Error('connection_not_found');
  const accessToken = await getAccessTokenForConnection(connection);
  const reviews = await listReviews(accessToken, connection.location_name);
  for (const r of reviews) {
    await db.query(
      `INSERT INTO gbp_reviews (connection_id, review_name, reviewer_name, star_rating, comment, reply_comment, review_create_time, synced_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (review_name) DO UPDATE SET reviewer_name=$3, star_rating=$4, comment=$5, reply_comment=$6, synced_at=now()`,
      [connectionId, r.name, (r.reviewer && r.reviewer.displayName) || '', r.starRating || 'STAR_RATING_UNSPECIFIED',
        r.comment || '', (r.reviewReply && r.reviewReply.comment) || null, r.createTime || null]
    );
  }
  return reviews.length;
}

module.exports = {
  isConfigured, getAuthUrl, exchangeCodeForTokens, getAccessTokenForConnection,
  listReviews, replyToReview, syncReviews, GbpApiError,
};
