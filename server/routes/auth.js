const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const db = require('../db');
const password = require('../lib/password');
const ah = require('../lib/asyncRoute');
const { requireAuth, SECRET } = require('../middleware/auth');
const sec = require('../middleware/security');
const { computeFingerprint } = require('../middleware/fingerprint');

const router = express.Router();
const LoginSchema = z.object({ email: z.string().max(1000).optional().default(''), password: z.string().max(1000).optional().default('') });
const PasswordChangeSchema = z.object({ current: z.string().max(1000).optional().default(''), next: z.string().max(1000).optional().default('') });
const COOKIE = 'token';
const SESSION = '2h';
const COOKIE_MAX_AGE = 2 * 60 * 60 * 1000; // 2h

const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// Hash factice : on fait TOUJOURS une vérification, même si l'e-mail n'existe pas,
// pour que le temps de réponse ne révèle pas quels comptes existent.
const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8Yt9Z1kQxQZ6j6dWn2lP2hzDyW1gYG'; // bcrypt("mot-de-passe-factice-anti-timing")

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production', // exige HTTPS une fois en ligne — voir README
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});

// "tv" (tokenVersion) permet de révoquer toutes les sessions d'un utilisateur côté serveur.
function issue(res, user) {
  const token = jwt.sign({ uid: user.id, clientId: user.client_id, tv: user.token_version || 0 }, SECRET, { algorithm: 'HS256', expiresIn: SESSION });
  res.cookie(COOKIE, token, cookieOpts());
}
const revoke = userId => db.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [userId]);

router.post('/login', ah(async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'invalid_credentials' });
  const email = String(parsed.data.email).trim().toLowerCase().slice(0, 254);
  const pw = String(parsed.data.password).slice(0, 200);

  const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const passOk = (await password.verify(user ? user.password_hash : DUMMY_HASH, pw, user ? user.password_algo : 'bcrypt')) && !!user;
  const locked = !!(user && user.lock_until && new Date(user.lock_until).getTime() > Date.now());

  if (locked) {
    // On ne dit « compte bloqué » qu'à celui qui connaît le bon mot de passe : un attaquant ne peut plus
    // deviner quels comptes existent. Pendant le blocage, les essais ne sont pas comptés.
    if (passOk) {
      const minutesLeft = Math.ceil((new Date(user.lock_until).getTime() - Date.now()) / 60000);
      return res.status(429).json({ error: 'account_locked', message: `Compte temporairement bloqué — réessayez dans ${minutesLeft} min.` });
    }
    sec.log('client_login_failed_locked', req, { id: user.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  if (!passOk) {
    if (user) {
      const attempts = (user.failed_attempts || 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await db.query('UPDATE users SET failed_attempts = 0, lock_until = $2 WHERE id = $1', [user.id, new Date(Date.now() + LOCK_DURATION_MS)]);
        sec.log('client_locked', req, { id: user.id });
      } else {
        await db.query('UPDATE users SET failed_attempts = $2 WHERE id = $1', [user.id, attempts]);
      }
    }
    sec.log('client_login_failed', req, { id: user ? user.id : null });
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  // Bascule transparente vers Argon2id si le compte vient encore de l'import bcrypt.
  if (user.password_algo !== 'argon2') {
    const newHash = await password.hash(pw);
    await db.query('UPDATE users SET password_hash = $2, password_algo = $3 WHERE id = $1', [user.id, newHash, 'argon2']);
  }

  // La connexion réussie "réétablit la confiance" : l'empreinte de session (User-Agent)
  // est (re)posée ici, même si l'appareil a changé depuis la dernière fois — sinon un
  // changement légitime d'appareil serait bloqué par le zero-trust à la requête suivante.
  await db.query('UPDATE users SET failed_attempts = 0, lock_until = NULL, session_fingerprint = $2 WHERE id = $1', [user.id, computeFingerprint(req)]);
  issue(res, user);
  res.json({ ok: true, name: user.name });
}));

router.post('/logout', ah(async (req, res) => {
  // Révoque le jeton côté serveur (et pas seulement le cookie). Coupe aussi les autres appareils.
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    await revoke(p.uid);
  } catch (e) { /* pas de session valide : rien à révoquer */ }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
}));

router.get('/me', requireAuth, ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [req.user.uid]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: 'unauthenticated' });
  const client = (await db.query('SELECT * FROM clients WHERE id = $1', [user.client_id])).rows[0];
  if (!client) return res.status(401).json({ error: 'unauthenticated' }); // avant : plantage si le client était supprimé
  res.json({ name: user.name, email: user.email, company: client.name, status: client.status });
}));

// Un client peut changer son mot de passe (le compte de démo, par exemple).
router.post('/password', requireAuth, ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [req.user.uid]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: 'unauthenticated' });
  const parsed = PasswordChangeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'invalid_credentials' });
  const b = parsed.data;
  const currentOk = await password.verify(user.password_hash, String(b.current || '').slice(0, 200), user.password_algo);
  if (!currentOk) {
    sec.log('client_password_bad_current', req, { id: user.id });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  const weak = sec.weakPassword(b.next, user.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  const newHash = await password.hash(b.next);
  await db.query(
    'UPDATE users SET password_hash = $2, password_algo = $3, token_version = token_version + 1 WHERE id = $1',
    [user.id, newHash, 'argon2']
  ); // revoque toutes les autres sessions
  const fresh = (await db.query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
  issue(res, fresh); // et redonne un jeton valide à celle-ci
  res.json({ ok: true });
}));

module.exports = router;
