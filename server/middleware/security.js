const db = require('../db');

// Journal d'audit immuable en base (table audit_logs) — qui a fait quoi, sans mot de passe.
// Appelé sans "await" par les routes (fire-and-forget) : un échec d'écriture du journal
// ne doit jamais faire échouer la requête métier en cours.
async function log(event, req, extra) {
  try {
    await db.query(
      'INSERT INTO audit_logs (event, ip, extra) VALUES ($1, $2, $3)',
      [event, req && req.ip, JSON.stringify(extra || {})]
    );
  } catch (err) {
    console.error('sec.log a échoué :', err.message);
  }
}

function weakPassword(pw, email) {
  const s = String(pw == null ? '' : pw);
  if (s.length < 8) return 'Le mot de passe doit faire au moins 8 caractères.';
  if (email && s.toLowerCase() === String(email).toLowerCase()) {
    return "Le mot de passe ne peut pas être identique à l'adresse e-mail.";
  }
  return null;
}

// Redirige vers HTTPS en production (derrière un reverse proxy qui pose x-forwarded-proto).
function forceHttps(req, res, next) {
  if (process.env.NODE_ENV === 'production' && req.headers['x-forwarded-proto'] === 'http') {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
}

// Bloque les requêtes qui changent un état (hors GET) venant d'une autre origine — anti-CSRF basique.
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // appels non-navigateur (ex: outils internes) — pas d'en-tête Origin
  try {
    if (new URL(origin).host !== req.headers.host) {
      return res.status(403).json({ error: 'cross_origin_forbidden' });
    }
  } catch (err) {
    return res.status(403).json({ error: 'cross_origin_forbidden' });
  }
  next();
}

// Empêche le cache (navigateur/proxy) de garder des pages admin après déconnexion.
function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

function bootChecks() {
  if (!process.env.STATS_ADMIN_SECRET) {
    console.warn('  ⚠️  STATS_ADMIN_SECRET n\'est pas défini — la route de mise à jour du compteur du site restera inaccessible.');
  }
}

module.exports = { log, weakPassword, forceHttps, sameOrigin, noStore, bootChecks };
