const express = require('express');
const db = require('../db');

const router = express.Router();

// Public — only fields safe to show publicly, only for creators who explicitly opted in.
router.get('/showcase', (req, res) => {
  const creators = db.get('partners')
    .filter({ type: 'creator', verified: true, publicOptIn: true, active: true })
    .value();

  const rows = creators.map(c => ({
    name: c.name,
    niche: c.niche,
    tier: c.tier,
    followers: c.followers,
    instagram: c.instagram,
    tiktok: c.tiktok,
  }));

  res.json(rows);
});

module.exports = router;
