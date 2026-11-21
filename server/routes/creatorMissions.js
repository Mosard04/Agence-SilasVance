const express = require('express');
const db = require('../db');
const { requirePartnerAuth } = require('../middleware/partnerAuth');

const router = express.Router();

router.get('/', requirePartnerAuth, (req, res) => {
  const missions = db.get('missions').filter({ creatorId: req.partner.pid }).value();
  res.json(missions.slice().reverse());
});

module.exports = router;
