const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const db = require('../db');
const password = require('../lib/password');
const ah = require('../lib/asyncRoute');
const { requireAdminAuth, SECRET } = require('../middleware/adminAuth');
const sec = require('../middleware/security');
const totp = require('../middleware/totp');
const { computeFingerprint } = require('../middleware/fingerprint');

const router = express.Router();
const LoginSchema = z.object({
  email: z.string().max(1000).optional().default(''),
  password: z.string().max(1000).optional().default(''),
  code: z.string().max(100).optional().default(''),
});
const COOKIE = 'admin_token';
const SESSION = '2h'; // plus court qu'avant (4 h) : le compte admin est le plus sensible
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const ENC_MATERIAL = process.env.TOTP_ENC_KEY || SECRET;
const ADMIN_MIN_PASSWORD = 12;

const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8Yt9Z1kQxQZ6j6dWn2lP2hzDyW1gYG';

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});
function issue(res, a) {
  res.cookie(COOKIE, jwt.sign({ aid: a.id, tv: a.token_version || 0 }, SECRET, { algorithm: 'HS256', expiresIn: SESSION }), cookieOpts());
}
const revoke = adminId => db.query('UPDATE admins SET token_version = token_version + 1 WHERE id = $1', [adminId]);
const getAdmin = async id => (await db.query('SELECT * FROM admins WHERE id = $1', [id])).rows[0];

async function recordFailure(admin, req, event) {
  if (admin) {
    const attempts = (admin.failed_attempts || 0) + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await db.query('UPDATE admins SET failed_attempts = 0, lock_until = $2 WHERE id = $1', [admin.id, new Date(Date.now() + LOCK_DURATION_MS)]);
      sec.log('admin_locked', req, { id: admin.id });
    } else {
      await db.query('UPDATE admins SET failed_attempts = $2 WHERE id = $1', [admin.id, attempts]);
    }
  }
  sec.log(event || 'admin_login_failed', req, { id: admin ? admin.id : null });
}

// Second facteur : code TOTP à 6 chiffres (usage unique par période) OU code de secours (usage unique).
async function checkSecondFactor(admin, code, req) {
  code = String(code || '').trim();
  if (/^\d{3}\s?\d{3}$/.test(code)) {
    let secret; try { secret = totp.decrypt(admin.totp_secret_enc, ENC_MATERIAL); } catch (e) { return false; }
    const step = totp.verify(secret, code, admin.totp_last_step || 0);
    if (!step) return false;
    await db.query('UPDATE admins SET totp_last_step = $2 WHERE id = $1', [admin.id, step]);
    return true;
  }
  const h = totp.sha(code), list = admin.recovery_hashes || [];
  if (code.length >= 10 && list.includes(h)) {
    await db.query('UPDATE admins SET recovery_hashes = $2 WHERE id = $1', [admin.id, list.filter(x => x !== h)]);
    sec.log('admin_recovery_code_used', req, { id: admin.id, left: list.length - 1 });
    return true;
  }
  return false;
}

router.post('/login', ah(async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'invalid_credentials' });
  const email = String(parsed.data.email).trim().toLowerCase().slice(0, 254);
  const pw = String(parsed.data.password).slice(0, 200);
  const code = String(parsed.data.code).slice(0, 32);

  const admin = (await db.query('SELECT * FROM admins WHERE email = $1', [email])).rows[0];
  const passOk = (await password.verify(admin ? admin.password_hash : DUMMY_HASH, pw, admin ? admin.password_algo : 'bcrypt')) && !!admin;
  const locked = !!(admin && admin.lock_until && new Date(admin.lock_until).getTime() > Date.now());

  if (locked) {
    if (passOk) {
      const minutesLeft = Math.ceil((new Date(admin.lock_until).getTime() - Date.now()) / 60000);
      return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
    }
    sec.log('admin_login_failed_locked', req, { id: admin.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  if (!passOk) { await recordFailure(admin, req); return res.status(401).json({ error: 'invalid_credentials' }); }

  if (admin.totp_enabled) {
    if (!code) return res.status(401).json({ error: 'totp_required' }); // mot de passe bon : on demande le code
    if (!(await checkSecondFactor(admin, code, req))) { await recordFailure(admin, req, 'admin_2fa_failed'); return res.status(401).json({ error: 'invalid_code', message: 'Code incorrect.' }); }
  }

  if (admin.password_algo !== 'argon2') {
    const newHash = await password.hash(pw);
    await db.query('UPDATE admins SET password_hash = $2, password_algo = $3 WHERE id = $1', [admin.id, newHash, 'argon2']);
  }

  // La connexion réussie "réétablit la confiance" : l'empreinte de session est
  // (re)posée ici, même si l'appareil a changé — sinon un changement légitime
  // d'appareil serait bloqué par le zero-trust dès la requête suivante.
  await db.query('UPDATE admins SET failed_attempts = 0, lock_until = NULL, session_fingerprint = $2 WHERE id = $1', [admin.id, computeFingerprint(req)]);
  issue(res, admin);
  sec.log('admin_login_ok', req, { id: admin.id, mfa: !!admin.totp_enabled });
  res.json({ ok: true, name: admin.name });
}));

router.post('/logout', ah(async (req, res) => {
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    await revoke(p.aid);
  } catch (e) { /* pas de session valide */ }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
}));

router.get('/me', requireAdminAuth, ah(async (req, res) => {
  const admin = await getAdmin(req.admin.aid);
  if (!admin) return res.status(401).json({ error: 'unauthenticated' });
  res.json({ name: admin.name, email: admin.email, role: admin.role, totpEnabled: !!admin.totp_enabled, recoveryLeft: (admin.recovery_hashes || []).length });
}));

// Changer le mot de passe (même route et mêmes champs qu'avant : le tableau de bord continue de fonctionner).
router.post('/change-password', requireAdminAuth, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const admin = await getAdmin(req.admin.aid);
  const currentOk = admin && await password.verify(admin.password_hash, String(currentPassword || '').slice(0, 200), admin.password_algo);
  if (!currentOk) {
    sec.log('admin_password_bad_current', req, { id: req.admin.aid });
    return res.status(401).json({ error: 'invalid_current_password' });
  }
  const weak = String(newPassword || '').length < ADMIN_MIN_PASSWORD
    ? `Le nouveau mot de passe doit faire au moins ${ADMIN_MIN_PASSWORD} caractères.` : sec.weakPassword(newPassword, admin.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  const newHash = await password.hash(newPassword);
  await db.query('UPDATE admins SET password_hash = $2, password_algo = $3, token_version = token_version + 1 WHERE id = $1', [admin.id, newHash, 'argon2']);
  issue(res, await getAdmin(admin.id));
  sec.log('admin_password_changed', req, { id: admin.id });
  res.json({ ok: true });
}));

/* ---------------- Double authentification ---------------- */
router.post('/2fa/setup', requireAdminAuth, ah(async (req, res) => {
  const admin = await getAdmin(req.admin.aid);
  const ok = admin && await password.verify(admin.password_hash, String((req.body || {}).currentPassword || '').slice(0, 200), admin.password_algo);
  if (!ok) return res.status(401).json({ error: 'invalid_current_password' });
  if (admin.totp_enabled) return res.status(409).json({ error: 'already_enabled', message: 'La double authentification est déjà active.' });
  const secret = totp.newSecret();
  await db.query('UPDATE admins SET totp_pending_enc = $2 WHERE id = $1', [admin.id, totp.encrypt(secret, ENC_MATERIAL)]);
  res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauth: totp.otpauth(admin.email, secret) });
}));

router.post('/2fa/enable', requireAdminAuth, ah(async (req, res) => {
  const admin = await getAdmin(req.admin.aid);
  if (!admin || !admin.totp_pending_enc) return res.status(400).json({ error: 'no_setup', message: 'Lance d’abord la configuration.' });
  const secret = totp.decrypt(admin.totp_pending_enc, ENC_MATERIAL);
  const step = totp.verify(secret, (req.body || {}).code, 0);
  if (!step) return res.status(401).json({ error: 'invalid_code', message: 'Code incorrect. Vérifie l’heure de ton téléphone.' });
  const rc = totp.newRecoveryCodes(8);
  await db.query(
    `UPDATE admins SET totp_enabled = true, totp_secret_enc = $2, totp_pending_enc = NULL, totp_last_step = $3,
       recovery_hashes = $4, token_version = token_version + 1 WHERE id = $1`,
    [admin.id, admin.totp_pending_enc, step, rc.hashes]
  );
  issue(res, await getAdmin(admin.id));
  sec.log('admin_2fa_enabled', req, { id: admin.id });
  res.json({ ok: true, recoveryCodes: rc.plain }); // affichés UNE SEULE FOIS
}));

router.post('/2fa/disable', requireAdminAuth, ah(async (req, res) => {
  const admin = await getAdmin(req.admin.aid);
  const b = req.body || {};
  if (!admin || !admin.totp_enabled) return res.status(400).json({ error: 'not_enabled' });
  const pwOk = await password.verify(admin.password_hash, String(b.currentPassword || '').slice(0, 200), admin.password_algo);
  if (!pwOk || !(await checkSecondFactor(admin, b.code, req))) {
    sec.log('admin_2fa_disable_failed', req, { id: admin.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  await db.query(
    `UPDATE admins SET totp_enabled = false, totp_secret_enc = NULL, totp_pending_enc = NULL, recovery_hashes = '{}', totp_last_step = 0,
       token_version = token_version + 1 WHERE id = $1`,
    [admin.id]
  );
  issue(res, await getAdmin(admin.id));
  sec.log('admin_2fa_disabled', req, { id: admin.id });
  res.json({ ok: true });
}));

module.exports = router;
