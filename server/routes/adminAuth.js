const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAdminAuth, SECRET } = require('../middleware/adminAuth');
const sec = require('../middleware/security');
const totp = require('../middleware/totp');

const router = express.Router();
const COOKIE = 'admin_token';
const SESSION = '2h';                           // plus court qu'avant (4 h) : le compte admin est le plus sensible
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const ENC_MATERIAL = process.env.TOTP_ENC_KEY || SECRET;
const ADMIN_MIN_PASSWORD = 12;

const DUMMY_HASH = bcrypt.hashSync('mot-de-passe-factice-anti-timing', 10);
const admins = () => db.get('admins');

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});
function issue(res, a) {
  res.cookie(COOKIE, jwt.sign({ aid: a.id, tv: a.tokenVersion || 0 }, SECRET, { algorithm: 'HS256', expiresIn: SESSION }), cookieOpts());
}
const revoke = a => admins().find({ id: a.id }).assign({ tokenVersion: (a.tokenVersion || 0) + 1 }).write();
const fresh = a => admins().find({ id: a.id }).value();

function recordFailure(admin, req, event) {
  if (admin) {
    const attempts = (admin.failedAttempts || 0) + 1;
    const update = { failedAttempts: attempts };
    if (attempts >= MAX_ATTEMPTS) {
      update.lockUntil = Date.now() + LOCK_DURATION_MS;
      update.failedAttempts = 0;
      sec.log('admin_locked', req, { id: admin.id });
    }
    admins().find({ id: admin.id }).assign(update).write();
  }
  sec.log(event || 'admin_login_failed', req, { id: admin ? admin.id : null });
}

// Second facteur : code TOTP à 6 chiffres (usage unique par période) OU code de secours (usage unique).
function checkSecondFactor(admin, code, req) {
  code = String(code || '').trim();
  if (/^\d{3}\s?\d{3}$/.test(code)) {
    let secret; try { secret = totp.decrypt(admin.totpSecretEnc, ENC_MATERIAL); } catch (e) { return false; }
    const step = totp.verify(secret, code, admin.totpLastStep || 0);
    if (!step) return false;
    admins().find({ id: admin.id }).assign({ totpLastStep: step }).write();
    return true;
  }
  const h = totp.sha(code), list = admin.recoveryHashes || [];
  if (code.length >= 10 && list.includes(h)) {
    admins().find({ id: admin.id }).assign({ recoveryHashes: list.filter(x => x !== h) }).write();
    sec.log('admin_recovery_code_used', req, { id: admin.id, left: list.length - 1 });
    return true;
  }
  return false;
}

router.post('/login', (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase().slice(0, 254);
  const password = String((req.body || {}).password || '').slice(0, 200);
  const code = String((req.body || {}).code || '').slice(0, 32);

  const admin = admins().find({ email }).value();
  const passOk = bcrypt.compareSync(password, admin ? admin.password_hash : DUMMY_HASH) && !!admin;
  const locked = !!(admin && admin.lockUntil && admin.lockUntil > Date.now());

  if (locked) {
    if (passOk) {
      const minutesLeft = Math.ceil((admin.lockUntil - Date.now()) / 60000);
      return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
    }
    sec.log('admin_login_failed_locked', req, { id: admin.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  if (!passOk) { recordFailure(admin, req); return res.status(401).json({ error: 'invalid_credentials' }); }

  if (admin.totpEnabled) {
    if (!code) return res.status(401).json({ error: 'totp_required' }); // mot de passe bon : on demande le code
    if (!checkSecondFactor(admin, code, req)) { recordFailure(admin, req, 'admin_2fa_failed'); return res.status(401).json({ error: 'invalid_code', message: 'Code incorrect.' }); }
  }

  admins().find({ id: admin.id }).assign({ failedAttempts: 0, lockUntil: null }).write();
  issue(res, admin);
  sec.log('admin_login_ok', req, { id: admin.id, mfa: !!admin.totpEnabled });
  res.json({ ok: true, name: admin.name });
});

router.post('/logout', (req, res) => {
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    const a = admins().find({ id: p.aid }).value();
    if (a) revoke(a);
  } catch (e) { /* pas de session valide */ }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAdminAuth, (req, res) => {
  const admin = admins().find({ id: req.admin.aid }).value();
  if (!admin) return res.status(401).json({ error: 'unauthenticated' });
  res.json({ name: admin.name, email: admin.email, totpEnabled: !!admin.totpEnabled, recoveryLeft: (admin.recoveryHashes || []).length });
});

// Changer le mot de passe (même route et mêmes champs qu'avant : le tableau de bord continue de fonctionner).
router.post('/change-password', requireAdminAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const admin = admins().find({ id: req.admin.aid }).value();
  if (!admin || !bcrypt.compareSync(String(currentPassword || '').slice(0, 200), admin.password_hash)) {
    sec.log('admin_password_bad_current', req, { id: req.admin.aid });
    return res.status(401).json({ error: 'invalid_current_password' });
  }
  const weak = String(newPassword || '').length < ADMIN_MIN_PASSWORD
    ? `Le nouveau mot de passe doit faire au moins ${ADMIN_MIN_PASSWORD} caractères.` : sec.weakPassword(newPassword, admin.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  admins().find({ id: admin.id }).assign({ password_hash: bcrypt.hashSync(String(newPassword), 12) }).write();
  revoke(admin); issue(res, fresh(admin)); // coupe toutes les autres sessions
  sec.log('admin_password_changed', req, { id: admin.id });
  res.json({ ok: true });
});

/* ---------------- Double authentification ---------------- */
router.post('/2fa/setup', requireAdminAuth, (req, res) => {
  const admin = admins().find({ id: req.admin.aid }).value();
  if (!admin || !bcrypt.compareSync(String((req.body || {}).currentPassword || '').slice(0, 200), admin.password_hash)) return res.status(401).json({ error: 'invalid_current_password' });
  if (admin.totpEnabled) return res.status(409).json({ error: 'already_enabled', message: 'La double authentification est déjà active.' });
  const secret = totp.newSecret();
  admins().find({ id: admin.id }).assign({ totpPendingEnc: totp.encrypt(secret, ENC_MATERIAL) }).write();
  res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauth: totp.otpauth(admin.email, secret) });
});

router.post('/2fa/enable', requireAdminAuth, (req, res) => {
  const admin = admins().find({ id: req.admin.aid }).value();
  if (!admin || !admin.totpPendingEnc) return res.status(400).json({ error: 'no_setup', message: 'Lance d’abord la configuration.' });
  const secret = totp.decrypt(admin.totpPendingEnc, ENC_MATERIAL);
  const step = totp.verify(secret, (req.body || {}).code, 0);
  if (!step) return res.status(401).json({ error: 'invalid_code', message: 'Code incorrect. Vérifie l’heure de ton téléphone.' });
  const rc = totp.newRecoveryCodes(8);
  admins().find({ id: admin.id }).assign({ totpEnabled: true, totpSecretEnc: admin.totpPendingEnc, totpPendingEnc: null, totpLastStep: step, recoveryHashes: rc.hashes }).write();
  revoke(admin); issue(res, fresh(admin));
  sec.log('admin_2fa_enabled', req, { id: admin.id });
  res.json({ ok: true, recoveryCodes: rc.plain }); // affichés UNE SEULE FOIS
});

router.post('/2fa/disable', requireAdminAuth, (req, res) => {
  const admin = admins().find({ id: req.admin.aid }).value();
  const b = req.body || {};
  if (!admin || !admin.totpEnabled) return res.status(400).json({ error: 'not_enabled' });
  if (!bcrypt.compareSync(String(b.currentPassword || '').slice(0, 200), admin.password_hash) || !checkSecondFactor(admin, b.code, req)) {
    sec.log('admin_2fa_disable_failed', req, { id: admin.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  admins().find({ id: admin.id }).assign({ totpEnabled: false, totpSecretEnc: null, totpPendingEnc: null, recoveryHashes: [], totpLastStep: 0 }).write();
  revoke(admin); issue(res, fresh(admin));
  sec.log('admin_2fa_disabled', req, { id: admin.id });
  res.json({ ok: true });
});

module.exports = router;