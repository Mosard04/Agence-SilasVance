const express = require('express');
const { z } = require('zod');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

const ApplicationSchema = z.object({
  firstName: z.string().max(1000).optional().default(''),
  lastName: z.string().max(1000).optional().default(''),
  email: z.string().max(1000).optional().default(''),
  phone: z.string().max(1000).optional().default(''),
  instagram: z.string().max(1000).optional().default(''),
  tiktok: z.string().max(1000).optional().default(''),
  niche: z.string().max(1000).optional().default(''),
  followers: z.number().finite().nonnegative().max(1e9).optional().default(0),
  acceptedCharter: z.boolean().optional().default(false),
  referredBy: z.string().max(1000).optional().default(''),
  publicOptIn: z.boolean().optional().default(false),
});

router.post('/', ah(async (req, res) => {
  const parsed = ApplicationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'missing_fields' });
  const { firstName, lastName, email, phone, instagram, tiktok, niche, followers, acceptedCharter, referredBy, publicOptIn } = parsed.data;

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
