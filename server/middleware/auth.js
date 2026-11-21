const jwt = require('jsonwebtoken');
const db = require('../db');

// In production, set JWT_SECRET as a real environment variable.
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies.token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    const payload = jwt.verify(token, SECRET); // { uid, clientId, tv }
    const user = db.get('users').find({ id: payload.uid }).value();
    if (!user || (user.tokenVersion || 0) !== (payload.tv || 0)) return res.status(401).json({ error: 'unauthenticated' });
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}

module.exports = { requireAuth, SECRET };
