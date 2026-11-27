const jwt = require('jsonwebtoken');
const db = require('../db');
const sec = require('./security');
const { checkFingerprint } = require('./fingerprint');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

async function requirePartnerAuth(req, res, next) {
  const token = req.cookies && req.cookies.partner_token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    const payload = jwt.verify(token, SECRET); // { pid, tv }
    const { rows } = await db.query('SELECT id, active, token_version, session_fingerprint FROM partners WHERE id = $1', [payload.pid]);
    const p = rows[0];
    if (!p || !p.active || (p.token_version || 0) !== (payload.tv || 0)) return res.status(401).json({ error: 'unauthenticated' });
    const fp = await checkFingerprint({ db, sec, table: 'partners', id: p.id, storedFingerprint: p.session_fingerprint, req, event: 'partner' });
    if (!fp.ok) return res.status(401).json({ error: 'unauthenticated' });
    req.partner = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}

module.exports = { requirePartnerAuth, SECRET };
