const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

// L'ancien formulaire statique est fermé : toute candidature passe désormais par
// l'entretien noté du Gatekeeper IA (voir routes/creatorGatekeeper.js), pour qu'aucun
// profil ne puisse contourner la grille de notation en appelant l'API directement.
router.post('/', (req, res) => {
  res.status(410).json({ error: 'application_closed', message: "Les candidatures passent désormais par l'entretien de sélection sur /createurs.html." });
});

// Public, aggregate-only — for honest social proof on the site.
router.get('/count', ah(async (req, res) => {
  const { rows } = await db.query('SELECT count(*) FROM creator_applications');
  res.json({ count: +rows[0].count });
}));

module.exports = router;
