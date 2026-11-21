const express = require('express');
const { z } = require('zod');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

const AuditSchema = z.object({
  company: z.string().max(1000).optional().default(''),
  website: z.string().max(1000).optional().default(''),
  challenge: z.string().max(10).optional().default(''),
  revenue: z.string().max(10).optional().default(''),
  wantsZoom: z.boolean().optional().default(false),
  objection: z.string().max(10).optional().default(''),
  email: z.string().max(1000).optional().default(''),
});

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

router.post('/', ah(async (req, res) => {
  const parsed = AuditSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'missing_fields' });
  const { company, website, challenge, revenue, wantsZoom, objection, email } = parsed.data;

  if (!company || !email) return res.status(400).json({ error: 'missing_fields' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'invalid_email' });
  if (!['A', 'B', 'C'].includes(revenue)) return res.status(400).json({ error: 'invalid_revenue' });

  const auditType = revenue === 'A' ? 'standard' : 'personalized'; // A -> auto report, B/C -> 48h personal video
  const wantsZoomBool = wantsZoom === true;

  await db.query(
    `INSERT INTO audits (company, website, challenge, revenue, wants_zoom, objection, email, audit_type, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'new')`,
    [
      String(company).slice(0, 200),
      String(website || '').slice(0, 300),
      CHALLENGE_LABELS[challenge] ? challenge : null,
      revenue,
      wantsZoomBool,
      !wantsZoomBool && OBJECTION_LABELS[objection] ? objection : null,
      String(email).slice(0, 200),
      auditType,
    ]
  );
  res.status(201).json({ ok: true, auditType });
}));

// Public, aggregate-only — for honest social proof (how many audits requested).
router.get('/count', ah(async (req, res) => {
  const { rows } = await db.query('SELECT count(*) FROM audits');
  res.json({ count: +rows[0].count });
}));

module.exports = router;
