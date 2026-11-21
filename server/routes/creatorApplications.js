const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

router.post('/', ah(async (req, res) => {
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

  await db.query(
    `INSERT INTO creator_applications (first_name, last_name, email, phone, instagram, tiktok, niche, followers,
                                        referred_by, public_opt_in, accepted_charter, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,'en_attente')`,
    [
      String(firstName).slice(0, 100), String(lastName).slice(0, 100), String(email).slice(0, 200),
      String(phone || '').slice(0, 40), String(instagram || '').slice(0, 200), String(tiktok || '').slice(0, 200),
      String(niche).slice(0, 100), Number(followers) || 0,
      String(referredBy || '').toLowerCase().trim().slice(0, 200), publicOptIn === true,
    ]
  );
  res.status(201).json({ ok: true });
}));

// Public, aggregate-only — for honest social proof on the site.
router.get('/count', ah(async (req, res) => {
  const { rows } = await db.query('SELECT count(*) FROM creator_applications');
  res.json({ count: +rows[0].count });
}));

module.exports = router;
