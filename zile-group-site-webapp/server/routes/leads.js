const express = require('express');
const db = require('../db');

const router = express.Router();

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

// Public endpoint — a prospect filling the contact form is not authenticated yet.
router.post('/', (req, res) => {
  const { name, email, company, branch, message } = req.body || {};

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'missing_fields' });
  }
  // Very light email sanity check — real validation belongs in a proper form library.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'invalid_email' });
  }

  const lead = {
    id: nextId('leads'),
    name: String(name).slice(0, 200),
    email: String(email).slice(0, 200),
    company: String(company || '').slice(0, 200),
    branch: ['marketing', 'automation', 'both'].includes(branch) ? branch : 'both',
    message: String(message).slice(0, 2000),
    status: 'new',
    created_at: new Date().toISOString(),
  };

  db.get('leads').push(lead).write();
  res.status(201).json({ ok: true });
});

// Public, aggregate-only count — used for honest social proof on the site.
// Never exposes names, emails, or messages.
router.get('/count', (req, res) => {
  const count = db.get('leads').value().length;
  res.json({ count });
});

module.exports = router;
