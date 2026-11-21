const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAuth, SECRET } = require('../middleware/auth');
const sec = require('../middleware/security');

const router = express.Router();
const COOKIE = 'token';
const SESSION = '2h';
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000; // 2h

const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// Hash factice : on fait TOUJOURS un bcrypt.compare, même si l'e-mail n'existe pas,
// pour que le temps de réponse ne révèle pas quels comptes existent.
const DUMMY_HASH = bcrypt.hashSync('mot-de-passe-factice-anti-timing', 10);
const users = () => db.get('users');

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production', // exige HTTPS une fois en ligne — voir README
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});

// "tv" (tokenVersion) permet de révoquer toutes les sessions d'un utilisateur côté serveur.
function issue(res, user) {
  const token = jwt.sign({ uid: user.id, clientId: user.client_id, tv: user.tokenVersion || 0 }, SECRET, { algorithm: 'HS256', expiresIn: SESSION });
  res.cookie(COOKIE, token, cookieOpts());
}
const revoke = u => users().find({ id: u.id }).assign({ tokenVersion: (u.tokenVersion || 0) + 1 }).write();

router.post('/login', (req, res) => {
  // String() : un objet ou un tableau envoyé à la place d'un texte ne fait plus planter la route.
  const email = String((req.body || {}).email || '').trim().toLowerCase().slice(0, 254);
  const password = String((req.body || {}).password || '').slice(0, 200);

  const user = users().find({ email }).value();
  const passOk = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH) && !!user;
  const locked = !!(user && user.lockUntil && user.lockUntil > Date.now());

  if (locked) {
    // On ne dit « compte bloqué » qu'à celui qui connaît le bon mot de passe : un attaquant ne peut plus
    // deviner quels comptes existent. Pendant le blocage, les essais ne sont pas comptés.
    if (passOk) {
      const minutesLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
      return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
    }
    sec.log('client_login_failed_locked', req, { id: user.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  if (!passOk) {
    if (user) {
      const attempts = (user.failedAttempts || 0) + 1;
      const update = { failedAttempts: attempts };
      if (attempts >= MAX_ATTEMPTS) {
        update.lockUntil = Date.now() + LOCK_DURATION_MS;
        update.failedAttempts = 0; // sinon, une seule erreur après le déblocage rebloquerait 15 min
        sec.log('client_locked', req, { id: user.id });
      }
      users().find({ id: user.id }).assign(update).write();
    }
    sec.log('client_login_failed', req, { id: user ? user.id : null });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  users().find({ id: user.id }).assign({ failedAttempts: 0, lockUntil: null }).write();
  issue(res, user);
  res.json({ ok: true, name: user.name });
});

router.post('/logout', (req, res) => {
  // Révoque le jeton côté serveur (et pas seulement le cookie). Coupe aussi les autres appareils.
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    const u = users().find({ id: p.uid }).value();
    if (u) revoke(u);
  } catch (e) { /* pas de session valide : rien à révoquer */ }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  const user = users().find({ id: req.user.uid }).value();
  if (!user) return res.status(401).json({ error: 'unauthenticated' });
  const client = db.get('clients').find({ id: user.client_id }).value();
  if (!client) return res.status(401).json({ error: 'unauthenticated' }); // avant : plantage si le client était supprimé
  res.json({ name: user.name, email: user.email, company: client.name, status: client.status });
});

// Nouveau : un client peut enfin changer son mot de passe (le compte de démo, par exemple).
router.post('/password', requireAuth, (req, res) => {
  const user = users().find({ id: req.user.uid }).value();
  if (!user) return res.status(401).json({ error: 'unauthenticated' });
  const b = req.body || {};
  if (!bcrypt.compareSync(String(b.current || '').slice(0, 200), user.password_hash)) {
    sec.log('client_password_bad_current', req, { id: user.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  const weak = sec.weakPassword(b.next, user.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  users().find({ id: user.id }).assign({ password_hash: bcrypt.hashSync(String(b.next), 12) }).write();
  revoke(user);                                    // coupe toutes les autres sessions
  issue(res, users().find({ id: user.id }).value()); // et redonne un jeton valide à celle-ci
  res.json({ ok: true });
});

module.exports = router;