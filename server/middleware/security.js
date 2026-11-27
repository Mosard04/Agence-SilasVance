const crypto = require('crypto');
const db = require('../db');
const auditChain = require('../lib/auditChain');

// Journal d'audit immuable en base (table audit_logs, chaînée par hash — voir
// lib/auditChain.js et migrations/006_immutable_audit.sql). Appelé sans "await"
// par les routes (fire-and-forget) : un échec d'écriture du journal ne doit jamais
// faire échouer la requête métier en cours.
// L'acteur (admin/partner/client/creator + son id) est détecté automatiquement à
// partir de req — aucun appelant n'a besoin de le préciser à la main.
async function log(event, req, extra) {
  try {
    const actorType = req && (req.admin ? 'admin' : req.partner ? 'partner' : req.user ? 'client' : req.creator ? 'creator' : null);
    const actorId = req && (
      req.admin ? req.admin.aid :
      req.partner ? req.partner.pid :
      req.user ? req.user.uid :
      req.creator ? req.creator.id : null
    );
    await auditChain.append({ event, ip: req && req.ip, actorType, actorId, extra });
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

// Jeton anti-CSRF (double-submit cookie) — complète sameOrigin ci-dessus par une
// vérification applicative indépendante des en-têtes Origin/Referer (que certains
// proxies ou vieux clients peuvent omettre). Le cookie n'est PAS httpOnly : il doit
// être lisible par le JS du site pour être recopié dans l'en-tête X-CSRF-Token à
// chaque requête (voir site/assets/zile-nav.js, chargé sur les 5 espaces). Un
// attaquant cross-site ne peut ni lire ce cookie (politique de même origine) ni
// ajouter cet en-tête personnalisé via un simple formulaire HTML piégé — c'est
// exactement ce que ce mécanisme empêche.
const CSRF_COOKIE = 'csrf_token';
function ensureCsrfCookie(req, res, next) {
  if (!req.cookies || !req.cookies[CSRF_COOKIE]) {
    const token = crypto.randomBytes(32).toString('hex');
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 180 * 24 * 60 * 60 * 1000, // 180 jours — un jeton double-submit n'a pas besoin de rotation fréquente
      path: '/',
    });
    if (!req.cookies) req.cookies = {};
    req.cookies[CSRF_COOKIE] = token;
  }
  next();
}

const CSRF_SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
function verifyCsrf(req, res, next) {
  if (CSRF_SAFE_METHODS.has(req.method)) return next();
  // Exemption ÉTROITE, explicitement autorisée par l'utilisateur, posée par un
  // chemin EXACT (pas par un en-tête que n'importe qui peut forger) : voir les
  // deux lignes app.use('/api/rag'|'/api/agents', ...) dans server.js, qui posent
  // ce drapeau UNIQUEMENT pour ces deux routes (authentifiées par clé API, voir
  // middleware/agencyAuth.js — pas par cookie de session, donc rien que le
  // double-submit CSRF puisse protéger ici). Tout le reste de /api/* reste
  // protégé exactement comme avant.
  if (req.skipCsrf) return next();
  const cookieToken = req.cookies && req.cookies[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({ error: 'csrf_token_invalid', message: 'Jeton de sécurité manquant ou invalide — rechargez la page et réessayez.' });
  }
  next();
}

// Empêche le cache (navigateur/proxy/CDN) de garder des réponses privées —
// obligatoire sur tout ce qui dépend d'un cookie de session, sinon un CDN placé
// devant l'app pourrait un jour servir la facture ou les données d'un visiteur A
// à un visiteur B. Posé par défaut sur toute /api (voir server.js) ; les quelques
// routes publiques (compteurs, vitrine créateurs...) le remplacent explicitement
// par publicCache().
function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// À poser explicitement sur les rares routes GET publiques (pas de cookie, même
// réponse pour tout le monde) — permet à un CDN de vraiment les mettre en cache
// à la frontière plutôt que de toujours redescendre jusqu'au serveur d'origine.
function publicCache(seconds) {
  return (req, res, next) => {
    res.setHeader('Cache-Control', `public, max-age=${seconds}`);
    next();
  };
}

function bootChecks() {
  if (!process.env.STATS_ADMIN_SECRET) {
    console.warn('  ⚠️  STATS_ADMIN_SECRET n\'est pas défini — la route de mise à jour du compteur du site restera inaccessible.');
  }
}

module.exports = { log, weakPassword, forceHttps, sameOrigin, ensureCsrfCookie, verifyCsrf, noStore, publicCache, bootChecks };
