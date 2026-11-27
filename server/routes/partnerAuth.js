const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const db = require('../db');
const password = require('../lib/password');
const ah = require('../lib/asyncRoute');
const { requirePartnerAuth, SECRET } = require('../middleware/partnerAuth');
const sec = require('../middleware/security');
const { computeFingerprint } = require('../middleware/fingerprint');

const router = express.Router();
const LoginSchema = z.object({ email: z.string().max(1000).optional().default(''), password: z.string().max(1000).optional().default('') });
const COOKIE = 'partner_token';
const SESSION = '2h';
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8Yt9Z1kQxQZ6j6dWn2lP2hzDyW1gYG';

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});

function issue(res, p) {
  res.cookie(COOKIE, jwt.sign({ pid: p.id, tv: p.token_version || 0 }, SECRET, { algorithm: 'HS256', expiresIn: SESSION }), cookieOpts());
}
const revoke = partnerId => db.query('UPDATE partners SET token_version = token_version + 1 WHERE id = $1', [partnerId]);
const getPartner = async id => (await db.query('SELECT * FROM partners WHERE id = $1', [id])).rows[0];

router.post('/login', ah(async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'invalid_credentials' });
  const email = String(parsed.data.email).trim().toLowerCase().slice(0, 254);
  const pw = String(parsed.data.password).slice(0, 200);

  const partner = (await db.query('SELECT * FROM partners WHERE email = $1', [email])).rows[0];
  const passOk = (await password.verify(partner ? partner.password_hash : DUMMY_HASH, pw, partner ? partner.password_algo : 'bcrypt')) && !!partner;
  const locked = !!(partner && partner.lock_until && new Date(partner.lock_until).getTime() > Date.now());

  if (locked) {
    // « Bloqué » n'est révélé qu'à celui qui connaît le bon mot de passe : pas d'énumération de comptes.
    if (passOk) {
      const minutesLeft = Math.ceil((new Date(partner.lock_until).getTime() - Date.now()) / 60000);
      return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
    }
    sec.log('partner_login_failed_locked', req, { id: partner.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  // Un partenaire désactivé reçoit exactement la même réponse qu'un mauvais mot de passe.
  if (!passOk || !partner.active) {
    if (partner) {
      const attempts = (partner.failed_attempts || 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await db.query('UPDATE partners SET failed_attempts = 0, lock_until = $2 WHERE id = $1', [partner.id, new Date(Date.now() + LOCK_DURATION_MS)]);
        sec.log('partner_locked', req, { id: partner.id });
      } else {
        await db.query('UPDATE partners SET failed_attempts = $2 WHERE id = $1', [partner.id, attempts]);
      }
    }
    sec.log('partner_login_failed', req, { id: partner ? partner.id : null });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  if (partner.password_algo !== 'argon2') {
    const newHash = await password.hash(pw);
    await db.query('UPDATE partners SET password_hash = $2, password_algo = $3 WHERE id = $1', [partner.id, newHash, 'argon2']);
  }

  // La connexion réussie "réétablit la confiance" : l'empreinte de session est
  // (re)posée ici, même si l'appareil a changé — sinon un changement légitime
  // d'appareil serait bloqué par le zero-trust dès la requête suivante.
  await db.query('UPDATE partners SET failed_attempts = 0, lock_until = NULL, session_fingerprint = $2 WHERE id = $1', [partner.id, computeFingerprint(req)]);
  issue(res, partner);
  res.json({ ok: true, name: partner.name });
}));

router.post('/logout', ah(async (req, res) => {
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    await revoke(p.pid);
  } catch (e) { /* pas de session valide */ }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
}));

router.get('/me', requirePartnerAuth, ah(async (req, res) => {
  const partner = await getPartner(req.partner.pid);
  if (!partner || !partner.active) return res.status(401).json({ error: 'unauthenticated' }); // un partenaire désactivé perd l'accès tout de suite
  res.json({
    name: partner.name, role: partner.role, department: partner.department, commissionRate: partner.commission_rate,
    type: partner.type || 'team',
    niche: partner.niche, instagram: partner.instagram, tiktok: partner.tiktok, followers: partner.followers,
    points: partner.points || 0, tier: partner.tier || null,
  });
}));

// Un partenaire peut changer le mot de passe que tu lui as donné au départ.
router.post('/password', requirePartnerAuth, ah(async (req, res) => {
  const partner = await getPartner(req.partner.pid);
  if (!partner || !partner.active) return res.status(401).json({ error: 'unauthenticated' });
  const b = req.body || {};
  const currentOk = await password.verify(partner.password_hash, String(b.current || '').slice(0, 200), partner.password_algo);
  if (!currentOk) {
    sec.log('partner_password_bad_current', req, { id: partner.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  const weak = sec.weakPassword(b.next, partner.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  const newHash = await password.hash(b.next);
  await db.query('UPDATE partners SET password_hash = $2, password_algo = $3, token_version = token_version + 1 WHERE id = $1', [partner.id, newHash, 'argon2']);
  issue(res, await getPartner(partner.id));
  res.json({ ok: true });
}));

module.exports = router;
