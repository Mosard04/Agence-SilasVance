const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requirePartnerAuth } = require('../middleware/partnerAuth');

const router = express.Router();

router.get('/', requirePartnerAuth, ah(async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM missions WHERE creator_id = $1 ORDER BY created_at DESC', [req.partner.pid]
  );
  res.json(rows);
}));

module.exports = router;
