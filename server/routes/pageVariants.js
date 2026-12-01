// A/B testing de texte/CTA (voir migrations/042_page_variants.sql) — PAS un
// editeur visuel complet : chaque variante est un objet de remplacements de
// texte applique par-dessus une page statique existante (site/assets/abtest.js).
// Repartition stable par cookie : un meme visiteur voit toujours la meme
// variante (pas de bascule qui fausserait ses propres statistiques), jamais
// de session serveur a gerer pour ca.
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

const COOKIE_MAX_AGE = 90 * 864e5; // 90 jours
const cookieName = (pageKey) => `ab_${pageKey.replace(/[^a-z0-9_-]/gi, '')}`;

router.get('/:pageKey/assign', ah(async (req, res) => {
  const pageKey = String(req.params.pageKey || '').slice(0, 60);
  const variants = (await db.query(
    'SELECT * FROM page_variants WHERE page_key = $1 AND active = true ORDER BY id', [pageKey]
  )).rows;
  if (!variants.length) return res.json({ variantKey: null, overrides: {} });

  const cookie = cookieName(pageKey);
  let chosen = variants.find(v => v.variant_key === req.cookies[cookie]);
  if (!chosen) {
    chosen = variants[crypto.randomInt(variants.length)];
    res.cookie(cookie, chosen.variant_key, { maxAge: COOKIE_MAX_AGE, httpOnly: false, sameSite: 'lax' });
  }
  await db.query(`INSERT INTO page_variant_events (variant_id, event_type) VALUES ($1,'impression')`, [chosen.id]);
  res.json({ variantKey: chosen.variant_key, overrides: chosen.overrides });
}));

router.post('/:pageKey/convert', ah(async (req, res) => {
  const pageKey = String(req.params.pageKey || '').slice(0, 60);
  const variantKey = req.cookies[cookieName(pageKey)];
  if (!variantKey) return res.json({ ok: true }); // pas de variante assignee, rien a logger
  const variant = (await db.query(
    'SELECT id FROM page_variants WHERE page_key = $1 AND variant_key = $2', [pageKey, variantKey]
  )).rows[0];
  if (variant) await db.query(`INSERT INTO page_variant_events (variant_id, event_type) VALUES ($1,'conversion')`, [variant.id]);
  res.json({ ok: true });
}));

module.exports = router;
