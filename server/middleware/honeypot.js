const cache = require('../lib/cache');
const sec = require('./security');

// 7 jours : assez long pour décourager un scanner, pas permanent — les IP sont
// souvent partagées/dynamiques (NAT, 4G, VPN), un ban définitif finirait par
// punir quelqu'un d'autre que l'attaquant d'origine.
const BAN_SECONDS = 7 * 24 * 60 * 60;
const BAN_PREFIX = 'honeypot:ban:';

// Chemins que seul un scanner automatique (dirb/gobuster, bots WordPress/PHP,
// recherche de .git/.env exposés) irait chercher sur cette app Node — aucune
// route réelle du site n'y correspond. Les toucher déclenche un ban immédiat
// (403 sur TOUT le site pendant 7 jours), pas juste un 404 silencieux.
const TRAP_PREFIXES = [
  '/wp-login', '/wp-admin', '/wp-content', '/wp-includes', '/wp-json', '/xmlrpc.php',
  '/.env', '/.git', '/.aws', '/.ssh', '/.docker',
  '/admin.php', '/administrator', '/phpmyadmin', '/phpMyAdmin', '/pma',
  '/config.php', '/configuration.php', '/vendor/phpunit', '/actuator', '/_profiler',
  '/server-status', '/cgi-bin', '/docker-compose.yml',
];

// Partagé avec server.js : une fois la Discrétion active (ADMIN_SECRET_PATH
// personnalisé), "/admin" lui-même devient un piège — plus personne de légitime
// n'a de raison d'y aller une fois l'Espace Admin déménagé.
function buildTrapList(realAdminPath) {
  const list = [...TRAP_PREFIXES];
  if (realAdminPath && realAdminPath !== 'admin') list.push('/admin');
  return list;
}

function isTrap(reqPath, traps) {
  const p = reqPath.toLowerCase();
  return traps.some(prefix => p.startsWith(prefix));
}

// Middleware unique, à poser tout en haut de la pile (avant helmet, rate limiting,
// etc.) : une IP déjà bannie ne doit consommer aucune autre ressource du serveur.
function middleware(realAdminPath) {
  const traps = buildTrapList(realAdminPath);
  return async (req, res, next) => {
    let banned = false;
    try { banned = !!(await cache.get(BAN_PREFIX + req.ip)); } catch (e) { /* cache indisponible : on ne bloque jamais le site pour ça */ }
    if (banned) return res.status(403).end();

    if (isTrap(req.path, traps)) {
      try { await cache.set(BAN_PREFIX + req.ip, true, BAN_SECONDS); } catch (e) { /* idem */ }
      sec.log('honeypot_triggered', req, { path: req.originalUrl });
      return res.status(403).end();
    }

    next();
  };
}

module.exports = { middleware, BAN_SECONDS, BAN_PREFIX };
