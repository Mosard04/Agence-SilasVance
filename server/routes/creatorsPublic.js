const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const cache = require('../lib/cache');

const router = express.Router();
const CACHE_KEY = 'creators:showcase';
const CACHE_TTL = 60; // secondes — liste publique, change rarement

// Public — only fields safe to show publicly, only for creators who explicitly opted in.
router.get('/showcase', ah(async (req, res) => {
  const cached = await cache.get(CACHE_KEY);
  if (cached) return res.json(cached);

  const { rows } = await db.query(
    "SELECT name, niche, tier, followers, instagram, tiktok FROM partners WHERE type = 'creator' AND verified = true AND public_opt_in = true AND active = true"
  );
  await cache.set(CACHE_KEY, rows, CACHE_TTL);
  res.json(rows);
}));

module.exports = router;
