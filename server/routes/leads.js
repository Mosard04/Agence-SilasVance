const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const sec = require('../middleware/security');
const leadDedup = require('../lib/leadDedup');

const router = express.Router();

const MAX_PER_HOUR = +process.env.LEADS_MAX_PER_HOUR || 200; // plafond GLOBAL : protège la base contre une inondation
const MAX_PER_EMAIL_DAY = 3;                                  // un même e-mail ne peut pas remplir ta boîte

// Seuls les textes sont acceptés (un tableau ou un objet est ignoré), sans caractères de controle, et BORNES.
const CTRL = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F\\u2028\\u2029]', 'g');
const text = (v, n) => (typeof v === 'string' ? v.replace(CTRL, '').trim().slice(0, n) : '');
const line = (v, n) => text(v, n).replace(/[\r\n\t]+/g, ' ');

// Forme attendue du corps de requête — rejette tout ce qui n'est pas une chaîne
// (objet, tableau, nombre...) avant même d'atteindre la logique métier ci-dessous.
const LeadSchema = z.object({
  name: z.string().max(1000).optional().default(''),
  email: z.string().max(1000).optional().default(''),
  company: z.string().max(1000).optional().default(''),
  branch: z.string().max(50).optional().default(''),
  message: z.string().max(10000).optional().default(''),
  website: z.string().max(1000).optional().default(''), // piège à robots
});

// Public endpoint — a prospect filling the contact form is not authenticated yet.
router.post('/', ah(async (req, res) => {
  const parsed = LeadSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'missing_fields' });
  const b = parsed.data;

  // Piège à robots : un champ caché "website" que seuls les robots remplissent.
  if (b.website.trim()) return res.status(201).json({ ok: true }); // faux succès : le robot ne sait pas qu'il est repéré

  const name = line(b.name, 100), email = line(b.email, 254).toLowerCase(), message = text(b.message, 2000);
  if (!name || !email || !message) return res.status(400).json({ error: 'missing_fields' });
  if (!/^[^\s@]{1,64}@[^\s@.]{1,190}(\.[^\s@.]{1,63}){1,5}$/.test(email)) return res.status(400).json({ error: 'invalid_email' });

  const recent = (await db.query("SELECT count(*) FROM leads WHERE created_at > now() - interval '1 hour'")).rows[0].count;
  if (+recent >= MAX_PER_HOUR) {
    sec.log('leads_flood_guard', req, { recent });
    return res.status(429).json({ error: 'too_many_requests' });
  }
  const sameEmail = (await db.query(
    "SELECT message FROM leads WHERE email = $1 AND created_at > now() - interval '24 hours'", [email]
  )).rows;
  // Doublon exact (double clic) ou trop de messages du même e-mail : on répond « ok » sans rien stocker.
  if (sameEmail.length >= MAX_PER_EMAIL_DAY || sameEmail.some(l => l.message === message)) return res.status(201).json({ ok: true });

  const branch = ['marketing', 'automation', 'both'].includes(b.branch) ? b.branch : 'both';
  // Empreinte (non réversible) de l'adresse IP : permet de repérer un spammeur répété sans conserver l'IP elle-même.
  const ipHash = crypto.createHmac('sha256', process.env.JWT_SECRET || 'zile').update(String(req.ip)).digest('hex').slice(0, 16);

  // Dédoublonnage : ce prospect a-t-il déjà une fiche (même email, n'importe quand,
  // n'importe quelle source) ? Si oui, cette soumission est rattachée à son historique
  // au lieu de créer une fiche indépendante — voir lib/leadDedup.js.
  const duplicateOfId = await leadDedup.findCanonicalLeadId(db, email);

  await db.query(
    'INSERT INTO leads (name, email, company, branch, message, status, ip_hash, duplicate_of_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [name, email, line(b.company, 200), branch, message, 'new', ipHash, duplicateOfId]
  );
  res.status(201).json({ ok: true });
}));

// Public, aggregate-only count — used for honest social proof on the site.
// Never exposes names, emails, or messages. Ne compte que les leads CANONIQUES
// (duplicate_of_id IS NULL) : une même personne qui revient 3 fois reste UNE
// personne dans ce chiffre, pas trois — voir lib/leadDedup.js.
router.get('/count', ah(async (req, res) => {
  // Cache-Control posé de façon centralisée dans server.js (voir la liste des
  // routes publiques juste après sec.noStore) — une seule source de vérité.
  const { rows } = await db.query('SELECT count(*) FROM leads WHERE duplicate_of_id IS NULL');
  res.json({ count: +rows[0].count });
}));

module.exports = router;
