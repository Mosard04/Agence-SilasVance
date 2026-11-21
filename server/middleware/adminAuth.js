const jwt = require('jsonwebtoken');
const db = require('../db');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

function requireAdminAuth(req, res, next) {
  const token = req.cookies && req.cookies.admin_token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    const payload = jwt.verify(token, SECRET); // { aid, tv }
    const a = db.get('admins').find({ id: payload.aid }).value();
    if (!a || (a.tokenVersion || 0) !== (payload.tv || 0)) return res.status(401).json({ error: 'unauthenticated' });
    req.admin = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}

module.exports = { requireAdminAuth, SECRET };
