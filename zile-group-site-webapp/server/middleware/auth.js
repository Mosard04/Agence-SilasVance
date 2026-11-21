const jwt = require('jsonwebtoken');

// In production, set JWT_SECRET as a real environment variable.
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';

function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies.token;
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  try {
    req.user = jwt.verify(token, SECRET); // { uid, clientId }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
}

module.exports = { requireAuth, SECRET };
