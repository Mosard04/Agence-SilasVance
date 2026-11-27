const jwt = require('jsonwebtoken');
const db = require('../db');
const sec = require('./security');
const { checkFingerprint } = require('./fingerprint');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

async function requireAdminAuth(req, res, next) {
  const token = req.cookies && req.cookies.admin_token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    const payload = jwt.verify(token, SECRET); // { aid, tv }
    const { rows } = await db.query('SELECT id, token_version, role, session_fingerprint FROM admins WHERE id = $1', [payload.aid]);
    const a = rows[0];
    if (!a || (a.token_version || 0) !== (payload.tv || 0)) return res.status(401).json({ error: 'unauthenticated' });
    const fp = await checkFingerprint({ db, sec, table: 'admins', id: a.id, storedFingerprint: a.session_fingerprint, req, event: 'admin' });
    if (!fp.ok) return res.status(401).json({ error: 'unauthenticated' });
    req.admin = { ...payload, role: a.role }; // role relu en base à chaque requête, jamais mis en cache dans le JWT
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}

module.exports = { requireAdminAuth, SECRET };
