// Lead magnets publics (voir migrations/037_lead_magnets.sql) — un visiteur
// laisse son e-mail pour débloquer un lien de téléchargement personnel à
// usage unique (jeton aléatoire), jamais un lien public partageable sans
// capture. Même discipline anti-robot/anti-flood que routes/leads.js.
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { z } = require('zod');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const sec = require('../middleware/security');
const { formLimiter } = require('../middleware/rateLimiters');
const { DOC_MIME_BY_EXT } = require('../lib/documentTypes');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'lead-magnets');

const CTRL = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F\\u2028\\u2029]', 'g');
const line = (v, n) => (typeof v === 'string' ? v.replace(CTRL, '').trim().slice(0, n).replace(/[\r\n\t]+/g, ' ') : '');

// publicCache seulement sur ces 2 lectures — jamais sur /unlock ou /download/:token
// ci-dessous, qui sont personnels et ne doivent jamais être mis en cache/partagés.
router.get('/', sec.publicCache(120), ah(async (req, res) => {
  const { rows } = await db.query(
    "SELECT slug, title, description, type FROM lead_magnets WHERE status = 'published' ORDER BY created_at DESC"
  );
  res.json(rows);
}));

router.get('/:slug', sec.publicCache(120), ah(async (req, res) => {
  const magnet = (await db.query(
    "SELECT slug, title, description, type FROM lead_magnets WHERE slug = $1 AND status = 'published'", [req.params.slug]
  )).rows[0];
  if (!magnet) return res.status(404).json({ error: 'not_found' });
  res.json(magnet);
}));

const UnlockSchema = z.object({
  name: z.string().max(1000).optional().default(''),
  email: z.string().max(1000).optional().default(''),
  company: z.string().max(1000).optional().default(''),
  website: z.string().max(1000).optional().default(''), // piège à robots
});

router.post('/:slug/unlock', formLimiter, ah(async (req, res) => {
  const magnet = (await db.query(
    "SELECT * FROM lead_magnets WHERE slug = $1 AND status = 'published'", [req.params.slug]
  )).rows[0];
  if (!magnet) return res.status(404).json({ error: 'not_found' });

  const parsed = UnlockSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'missing_fields' });
  const b = parsed.data;
  if (b.website.trim()) return res.status(201).json({ ok: true, downloadUrl: null }); // faux succès pour le robot

  const name = line(b.name, 100), email = line(b.email, 254).toLowerCase();
  if (!name || !email) return res.status(400).json({ error: 'missing_fields' });
  if (!/^[^\s@]{1,64}@[^\s@.]{1,190}(\.[^\s@.]{1,63}){1,5}$/.test(email)) return res.status(400).json({ error: 'invalid_email' });

  const ipHash = crypto.createHmac('sha256', process.env.JWT_SECRET || 'zile').update(String(req.ip)).digest('hex').slice(0, 16);
  const accessToken = crypto.randomBytes(24).toString('hex');

  await db.query(
    `INSERT INTO lead_magnet_downloads (lead_magnet_id, name, email, company, access_token, ip_hash) VALUES ($1,$2,$3,$4,$5,$6)`,
    [magnet.id, name, email, line(b.company, 200), accessToken, ipHash]
  );

  res.status(201).json({ ok: true, downloadUrl: `/api/lead-magnets/download/${accessToken}` });
}));

// Jeton à usage personnel — pas de limite de nombre de téléchargements (un
// lien mailé peut légitimement être rouvert), mais jamais devinable (24 octets
// aléatoires) et jamais listé publiquement.
router.get('/download/:token', ah(async (req, res) => {
  const download = (await db.query(
    `SELECT d.*, m.filename, m.original_name FROM lead_magnet_downloads d
     JOIN lead_magnets m ON m.id = d.lead_magnet_id WHERE d.access_token = $1`, [req.params.token]
  )).rows[0];
  if (!download) return res.status(404).send('Lien invalide ou expiré.');

  const filePath = path.join(UPLOAD_DIR, download.filename);
  if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) return res.status(404).send('Fichier introuvable.');

  if (!download.downloaded_at) {
    await db.query('UPDATE lead_magnet_downloads SET downloaded_at = now() WHERE id = $1', [download.id]);
  }

  const ext = path.extname(download.filename).slice(1).toLowerCase();
  res.set({
    'Content-Type': DOC_MIME_BY_EXT[ext] || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${download.original_name}"`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  res.sendFile(filePath, { dotfiles: 'deny' });
}));

module.exports = router;
module.exports.UPLOAD_DIR = UPLOAD_DIR;
