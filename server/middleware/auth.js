const jwt = require('jsonwebtoken');
const db = require('../db');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

async function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies.token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    const payload = jwt.verify(token, SECRET); // { uid, clientId, tv }
    const { rows } = await db.query('SELECT id, token_version FROM users WHERE id = $1', [payload.uid]);
    const user = rows[0];
    if (!user || (user.token_version || 0) !== (payload.tv || 0)) return res.status(401).json({ error: 'unauthenticated' });
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}

module.exports = { requireAuth, SECRET };
