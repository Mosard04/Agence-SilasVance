const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requirePartnerAuth, SECRET } = require('../middleware/partnerAuth');

const router = express.Router();
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

router.post('/login', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  const partner = db.get('partners').find({ email }).value();

  if (partner && partner.lockUntil && partner.lockUntil > Date.now()) {
    const minutesLeft = Math.ceil((partner.lockUntil - Date.now()) / 60000);
    return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
  }

  const valid = partner && partner.active && bcrypt.compareSync(password, partner.password_hash);

  if (!valid) {
    if (partner) {
      const attempts = (partner.failedAttempts || 0) + 1;
      const update = { failedAttempts: attempts };
      if (attempts >= MAX_ATTEMPTS) update.lockUntil = Date.now() + LOCK_DURATION_MS;
      db.get('partners').find({ id: partner.id }).assign(update).write();
    }
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  db.get('partners').find({ id: partner.id }).assign({ failedAttempts: 0, lockUntil: null }).write();

  const token = jwt.sign({ pid: partner.id }, SECRET, { expiresIn: '2h' });
  res.cookie('partner_token', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: COOKIE_MAX_AGE,
  });
  res.json({ ok: true, name: partner.name });
});

router.post('/logout', (req, res) => {
  res.clearCookie('partner_token');
  res.json({ ok: true });
});

router.get('/me', requirePartnerAuth, (req, res) => {
  const partner = db.get('partners').find({ id: req.partner.pid }).value();
  if (!partner) return res.status(401).json({ error: 'unauthenticated' });
  res.json({
    name: partner.name, role: partner.role, department: partner.department, commissionRate: partner.commissionRate,
    type: partner.type || 'team',
    niche: partner.niche, instagram: partner.instagram, tiktok: partner.tiktok, followers: partner.followers,
    points: partner.points || 0, tier: partner.tier || null,
  });
});

module.exports = router;
