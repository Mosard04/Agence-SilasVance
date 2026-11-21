const express = require('express');
const db = require('../db');

const router = express.Router();

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

router.post('/', (req, res) => {
  const { firstName, lastName, email, phone, instagram, tiktok, niche, followers, acceptedCharter, referredBy, publicOptIn } = req.body || {};

  if (!firstName || !lastName || !email || !niche) {
    return res.status(400).json({ error: 'missing_fields' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'invalid_email' });
  }
  if (acceptedCharter !== true) {
    return res.status(400).json({ error: 'charter_not_accepted' });
  }

  const application = {
    id: nextId('creator_applications'),
    firstName: String(firstName).slice(0, 100),
    lastName: String(lastName).slice(0, 100),
    email: String(email).slice(0, 200),
    phone: String(phone || '').slice(0, 40),
    instagram: String(instagram || '').slice(0, 200),
    tiktok: String(tiktok || '').slice(0, 200),
    niche: String(niche).slice(0, 100),
    followers: Number(followers) || 0,
    referredBy: String(referredBy || '').toLowerCase().trim().slice(0, 200),
    publicOptIn: publicOptIn === true,
    acceptedCharter: true,
    status: 'en_attente', // en_attente | approuve | refuse
    created_at: new Date().toISOString(),
  };

  db.get('creator_applications').push(application).write();
  res.status(201).json({ ok: true });
});

// Public, aggregate-only — for honest social proof on the site.
router.get('/count', (req, res) => {
  res.json({ count: db.get('creator_applications').value().length });
});

module.exports = router;
