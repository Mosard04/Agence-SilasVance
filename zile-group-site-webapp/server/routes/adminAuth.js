const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAdminAuth, SECRET } = require('../middleware/adminAuth');

const router = express.Router();
const COOKIE_MAX_AGE = 4 * 60 * 60 * 1000; // 4h — admin sessions can run a bit longer
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

router.post('/login', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  const admin = db.get('admins').find({ email }).value();

  if (admin && admin.lockUntil && admin.lockUntil > Date.now()) {
    const minutesLeft = Math.ceil((admin.lockUntil - Date.now()) / 60000);
    return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
  }

  const valid = admin && bcrypt.compareSync(password, admin.password_hash);

  if (!valid) {
    if (admin) {
      const attempts = (admin.failedAttempts || 0) + 1;
      const update = { failedAttempts: attempts };
      if (attempts >= MAX_ATTEMPTS) update.lockUntil = Date.now() + LOCK_DURATION_MS;
      db.get('admins').find({ id: admin.id }).assign(update).write();
    }
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  db.get('admins').find({ id: admin.id }).assign({ failedAttempts: 0, lockUntil: null }).write();

  const token = jwt.sign({ aid: admin.id }, SECRET, { expiresIn: '4h' });
  res.cookie('admin_token', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: COOKIE_MAX_AGE,
  });
  res.json({ ok: true, name: admin.name });
});

router.post('/logout', (req, res) => {
  res.clearCookie('admin_token');
  res.json({ ok: true });
});

router.get('/me', requireAdminAuth, (req, res) => {
  const admin = db.get('admins').find({ id: req.admin.aid }).value();
  if (!admin) return res.status(401).json({ error: 'unauthenticated' });
  res.json({ name: admin.name, email: admin.email });
});

// Change password from inside the dashboard — no script/terminal required.
router.post('/change-password', requireAdminAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const admin = db.get('admins').find({ id: req.admin.aid }).value();
  if (!admin || !bcrypt.compareSync(currentPassword || '', admin.password_hash)) {
    return res.status(401).json({ error: 'invalid_current_password' });
  }
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'weak_password', message: 'Le nouveau mot de passe doit faire au moins 8 caractères.' });
  }
  db.get('admins').find({ id: admin.id }).assign({ password_hash: bcrypt.hashSync(newPassword, 10) }).write();
  res.json({ ok: true });
});

module.exports = router;
