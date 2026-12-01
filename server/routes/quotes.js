// Configurateur de devis public (voir lib/quoteConfigurator.js pour la grille
// de prix et le calcul). Même discipline que routes/leads.js : public, non
// authentifié, piège à robots, anti-flood — un prospect qui remplit ce
// formulaire n'a pas de session.
const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const sec = require('../middleware/security');
const quoteConfigurator = require('../lib/quoteConfigurator');
const { formLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

const MAX_PER_HOUR = +process.env.QUOTES_MAX_PER_HOUR || 100;

const CTRL = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F\\u2028\\u2029]', 'g');
const text = (v, n) => (typeof v === 'string' ? v.replace(CTRL, '').trim().slice(0, n) : '');
const line = (v, n) => text(v, n).replace(/[\r\n\t]+/g, ' ');

router.get('/config', ah(async (req, res) => {
  res.json(quoteConfigurator.getPublicConfig());
}));

const QuoteSchema = z.object({
  name: z.string().max(1000).optional().default(''),
  email: z.string().max(1000).optional().default(''),
  company: z.string().max(1000).optional().default(''),
  phone: z.string().max(1000).optional().default(''),
  message: z.string().max(10000).optional().default(''),
  department: z.string().max(50).optional().default(''),
  tierKey: z.string().max(100).optional().default(''),
  addonKeys: z.array(z.string().max(100)).max(20).optional().default([]),
  website: z.string().max(1000).optional().default(''), // piège à robots
});

// formLimiter seulement ici (20/h/IP) — pas sur GET /config, qui se charge à
// chaque visite de la page et n'a rien d'un formulaire à protéger du flood.
router.post('/', formLimiter, ah(async (req, res) => {
  const parsed = QuoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'missing_fields' });
  const b = parsed.data;

  if (b.website.trim()) return res.status(201).json({ ok: true }); // faux succès pour le robot

  const name = line(b.name, 100), email = line(b.email, 254).toLowerCase();
  if (!name || !email || !b.department) return res.status(400).json({ error: 'missing_fields' });
  if (!/^[^\s@]{1,64}@[^\s@.]{1,190}(\.[^\s@.]{1,63}){1,5}$/.test(email)) return res.status(400).json({ error: 'invalid_email' });

  // Recalculé entièrement côté serveur — ce que le client a choisi (clés),
  // jamais ce qu'il prétend que ça coûte.
  const estimate = quoteConfigurator.computeEstimate(b.department, b.tierKey, b.addonKeys);
  if (!estimate) return res.status(400).json({ error: 'invalid_configuration' });

  const recent = (await db.query("SELECT count(*) FROM quote_requests WHERE created_at > now() - interval '1 hour'")).rows[0].count;
  if (+recent >= MAX_PER_HOUR) {
    sec.log('quotes_flood_guard', req, { recent });
    return res.status(429).json({ error: 'too_many_requests' });
  }

  const ipHash = crypto.createHmac('sha256', process.env.JWT_SECRET || 'zile').update(String(req.ip)).digest('hex').slice(0, 16);

  await db.query(
    `INSERT INTO quote_requests (name, email, company, phone, message, department, tier_key, addon_keys, estimated_min_usd, estimated_max_usd, billing_period, ip_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [name, email, line(b.company, 200), line(b.phone, 50), text(b.message, 2000), b.department, b.tierKey,
      JSON.stringify(estimate.addonKeys), estimate.minUsd, estimate.maxUsd, estimate.billingPeriod, ipHash]
  );

  res.status(201).json({ ok: true, estimate: { minUsd: estimate.minUsd, maxUsd: estimate.maxUsd, billingPeriod: estimate.billingPeriod } });
}));

module.exports = router;
