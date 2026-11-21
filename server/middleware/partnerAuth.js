const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

function requirePartnerAuth(req, res, next) {
  const token = req.cookies && req.cookies.partner_token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    req.partner = jwt.verify(token, SECRET); // { pid }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}
const p = db.get('partners').find({ id: payload.pid }).value();
if (!p || !p.active || (p.tokenVersion || 0) !== (payload.tv || 0)) return res.status(401).json({ error: 'unauthenticated' });
module.exports = { requirePartnerAuth, SECRET };
