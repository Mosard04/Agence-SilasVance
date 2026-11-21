const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

// Public — only fields safe to show publicly, only for creators who explicitly opted in.
router.get('/showcase', ah(async (req, res) => {
  const { rows } = await db.query(
    "SELECT name, niche, tier, followers, instagram, tiktok FROM partners WHERE type = 'creator' AND verified = true AND public_opt_in = true AND active = true"
  );
  res.json(rows);
}));

module.exports = router;
