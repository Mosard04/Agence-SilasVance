const rateLimit = require('express-rate-limit');
const { makeRateLimitStore } = require('../lib/cache');

// Store partagé (Redis) si REDIS_URL est défini, sinon chaque worker compte pour
// son propre compte (comportement actuel). En cluster/multi-serveurs avec Redis,
// les limites ci-dessous s'appliquent une seule fois par IP, peu importe le nombre
// de workers ou de machines qui répondent — voir server/lib/cache.js.

// Login: the classic brute-force target. Tight limit, per IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  store: makeRateLimitStore('rl:login:'),
  message: { error: 'too_many_attempts', message: 'Trop de tentatives — réessayez dans 15 minutes.' },
});

// Public forms (contact, audit diagnostic): generous enough for real visitors,
// tight enough to stop a script from spamming your database or your inbox.
const formLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  store: makeRateLimitStore('rl:form:'),
  message: { error: 'too_many_requests', message: 'Trop de soumissions — réessayez plus tard.' },
});

// General API traffic: a loose net to slow down large-scale scripted abuse
// without affecting normal browsing of the site's data endpoints.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  store: makeRateLimitStore('rl:general:'),
});

// Messages des agents IA (Neuro-Closer, Gatekeeper) : chaque appel coûte un vrai
// appel API Claude (argent réel), contrairement au reste du trafic. MAX_MESSAGES_PER_SESSION
// plafonne déjà UNE conversation, mais rien n'empêchait de créer beaucoup de sessions
// depuis la même IP — ce plafond-ci borne le coût réel par IP, indépendamment du
// nombre de sessions ouvertes. Assez large pour une vraie conversation (une session
// complète fait 30-40 messages max), trop serré pour un script qui enchaîne les sessions.
const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  store: makeRateLimitStore('rl:chat:'),
  message: { error: 'too_many_requests', message: 'Trop de messages envoyés — réessayez dans quelques minutes.' },
});

module.exports = { loginLimiter, formLimiter, generalLimiter, chatLimiter };
