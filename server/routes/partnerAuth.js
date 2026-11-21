const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requirePartnerAuth, SECRET } = require('../middleware/partnerAuth');
const sec = require('../middleware/security');

const router = express.Router();
const COOKIE = 'partner_token';
const SESSION = '2h';
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

// bcrypt.compare est toujours exécuté, même pour un e-mail inconnu : temps de réponse identique.
const DUMMY_HASH = bcrypt.hashSync('mot-de-passe-factice-anti-timing', 10);
const partners = () => db.get('partners');

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});

// "tv" (tokenVersion) permet de révoquer les sessions d'un partenaire côté serveur.
function issue(res, p) {
  res.cookie(COOKIE, jwt.sign({ pid: p.id, tv: p.tokenVersion || 0 }, SECRET, { algorithm: 'HS256', expiresIn: SESSION }), cookieOpts());
}
const revoke = p => partners().find({ id: p.id }).assign({ tokenVersion: (p.tokenVersion || 0) + 1 }).write();

router.post('/login', (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase().slice(0, 254);
  const password = String((req.body || {}).password || '').slice(0, 200);

  const partner = partners().find({ email }).value();
  const passOk = bcrypt.compareSync(password, partner ? partner.password_hash : DUMMY_HASH) && !!partner;
  const locked = !!(partner && partner.lockUntil && partner.lockUntil > Date.now());

  if (locked) {
    // « Bloqué » n'est révélé qu'à celui qui connaît le bon mot de passe : pas d'énumération de comptes.
    if (passOk) {
      const minutesLeft = Math.ceil((partner.lockUntil - Date.now()) / 60000);
      return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
    }
    sec.log('partner_login_failed_locked', req, { id: partner.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  // Un partenaire désactivé reçoit exactement la même réponse qu'un mauvais mot de passe.
  if (!passOk || !partner.active) {
    if (partner) {
      const attempts = (partner.failedAttempts || 0) + 1;
      const update = { failedAttempts: attempts };
      if (attempts >= MAX_ATTEMPTS) {
        update.lockUntil = Date.now() + LOCK_DURATION_MS;
        update.failedAttempts = 0; // sinon, une seule erreur après le déblocage rebloquerait 15 min
        sec.log('partner_locked', req, { id: partner.id });
      }
      partners().find({ id: partner.id }).assign(update).write();
    }
    sec.log('partner_login_failed', req, { id: partner ? partner.id : null });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  partners().find({ id: partner.id }).assign({ failedAttempts: 0, lockUntil: null }).write();
  issue(res, partner);
  res.json({ ok: true, name: partner.name });
});

router.post('/logout', (req, res) => {
  // Révoque le jeton côté serveur, pas seulement le cookie.
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    const u = partners().find({ id: p.pid }).value();
    if (u) revoke(u);
  } catch (e) { /* pas de session valide : rien à révoquer */ }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requirePartnerAuth, (req, res) => {
  const partner = partners().find({ id: req.partner.pid }).value();
  if (!partner || !partner.active) return res.status(401).json({ error: 'unauthenticated' }); // un partenaire désactivé perd l'accès tout de suite
  res.json({
    name: partner.name, role: partner.role, department: partner.department, commissionRate: partner.commissionRate,
    type: partner.type || 'team',
    niche: partner.niche, instagram: partner.instagram, tiktok: partner.tiktok, followers: partner.followers,
    points: partner.points || 0, tier: partner.tier || null,
  });
});

// Nouveau : un partenaire peut changer le mot de passe que tu lui as donné au départ.
router.post('/password', requirePartnerAuth, (req, res) => {
  const partner = partners().find({ id: req.partner.pid }).value();
  if (!partner || !partner.active) return res.status(401).json({ error: 'unauthenticated' });
  const b = req.body || {};
  if (!bcrypt.compareSync(String(b.current || '').slice(0, 200), partner.password_hash)) {
    sec.log('partner_password_bad_current', req, { id: partner.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  const weak = sec.weakPassword(b.next, partner.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  partners().find({ id: partner.id }).assign({ password_hash: bcrypt.hashSync(String(b.next), 12) }).write();
  revoke(partner);
  issue(res, partners().find({ id: partner.id }).value());
  res.json({ ok: true });
});

module.exports = router;