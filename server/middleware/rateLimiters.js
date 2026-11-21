const rateLimit = require('express-rate-limit');

// Login: the classic brute-force target. Tight limit, per IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_attempts', message: 'Trop de tentatives — réessayez dans 15 minutes.' },
});

// Public forms (contact, audit diagnostic): generous enough for real visitors,
// tight enough to stop a script from spamming your database or your inbox.
const formLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_requests', message: 'Trop de soumissions — réessayez plus tard.' },
});

// General API traffic: a loose net to slow down large-scale scripted abuse
// without affecting normal browsing of the site's data endpoints.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { loginLimiter, formLimiter, generalLimiter };
