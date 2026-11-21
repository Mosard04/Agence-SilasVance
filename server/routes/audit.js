const express = require('express');
const db = require('../db');

const router = express.Router();

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

const CHALLENGE_LABELS = {
  A: 'Réponses trop lentes / clients perdus',
  B: "Équipe surchargée par des tâches répétitives",
  C: 'Pas assez de nouveaux prospects',
  D: 'Outils déconnectés, suivi client perdu',
};
const REVENUE_LABELS = { A: '< 5 000 USD/mois', B: '5 000 - 20 000 USD/mois', C: '> 20 000 USD/mois' };
const OBJECTION_LABELS = {
  A: "N'est pas décisionnaire",
  B: 'Pas assez confiance dans un audit gratuit',
  C: 'Mauvais moment / pas de budget actuel',
  D: 'Préfère avancer par écrit d\'abord',
};

router.post('/', (req, res) => {
  const { company, website, challenge, revenue, wantsZoom, objection, email } = req.body || {};

  if (!company || !email) return res.status(400).json({ error: 'missing_fields' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'invalid_email' });
  if (!['A', 'B', 'C'].includes(revenue)) return res.status(400).json({ error: 'invalid_revenue' });

  const auditType = revenue === 'A' ? 'standard' : 'personalized'; // A -> auto report, B/C -> 48h personal video

  const record = {
    id: nextId('audits'),
    company: String(company).slice(0, 200),
    website: String(website || '').slice(0, 300),
    challenge: CHALLENGE_LABELS[challenge] ? challenge : null,
    revenue,
    wantsZoom: wantsZoom === true,
    objection: !wantsZoom && OBJECTION_LABELS[objection] ? objection : null,
    email: String(email).slice(0, 200),
    auditType,
    status: 'new',
    created_at: new Date().toISOString(),
  };

  db.get('audits').push(record).write();
  res.status(201).json({ ok: true, auditType });
});

// Public, aggregate-only — for honest social proof (how many audits requested).
router.get('/count', (req, res) => {
  res.json({ count: db.get('audits').value().length });
});

module.exports = router;
