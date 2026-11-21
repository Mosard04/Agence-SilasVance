const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAuth, SECRET } = require('../middleware/auth');

const router = express.Router();
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000; // 2h

const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

router.post('/login', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  const user = db.get('users').find({ email }).value();

  // Account-level lockout — a second layer on top of the per-IP rate limiter,
  // so a distributed attack (many IPs, one account) is still blocked.
  if (user && user.lockUntil && user.lockUntil > Date.now()) {
    const minutesLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
    return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
  }

  const valid = user && bcrypt.compareSync(password, user.password_hash);

  if (!valid) {
    if (user) {
      const attempts = (user.failedAttempts || 0) + 1;
      const update = { failedAttempts: attempts };
      if (attempts >= MAX_ATTEMPTS) update.lockUntil = Date.now() + LOCK_DURATION_MS;
      db.get('users').find({ id: user.id }).assign(update).write();
    }
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  // Successful login — reset the counter.
  db.get('users').find({ id: user.id }).assign({ failedAttempts: 0, lockUntil: null }).write();

  const token = jwt.sign({ uid: user.id, clientId: user.client_id }, SECRET, { expiresIn: '2h' });
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production', // requires HTTPS once deployed — see README
    maxAge: COOKIE_MAX_AGE,
  });
  res.json({ ok: true, name: user.name });
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  const user = db.get('users').find({ id: req.user.uid }).value();
  if (!user) return res.status(401).json({ error: 'unauthenticated' });
  const client = db.get('clients').find({ id: user.client_id }).value();
  res.json({ name: user.name, email: user.email, company: client.name, status: client.status });
});

module.exports = router;
