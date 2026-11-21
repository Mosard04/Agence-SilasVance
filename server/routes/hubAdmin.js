// Creator Hub — API côté admin (toi). Monté sur /api/admin-hub, protégé par TON middleware admin.
const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { PLAN_KEYS } = require('../config/hubConfig');

const log = (escrowId, type, note) =>
  db.query("INSERT INTO escrow_events (escrow_id, type, actor_role, note) VALUES ($1,$2,'admin',$3)", [escrowId, type, note || '']);

// Transitions autorisées : action -> [statuts de départ, statut d'arrivée, colonne date]
const T = {
  fund: [['published'], 'funded', 'funded_at'],
  validate: [['delivered'], 'validated', 'validated_at'],
  release: [['validated'], 'released', 'released_at'],
  dispute: [['funded', 'delivered'], 'disputed', null],
  cancel: [['published'], 'cancelled', null],
};

module.exports = function (requireAdmin) {
  if (typeof requireAdmin !== 'function') throw new Error('hubAdmin: middleware admin manquant (voir server.js)');
  const router = express.Router();
  router.use(requireAdmin);

  // Base créateurs (e-mail visible seulement si consentement marketing donné)
  router.get('/creators', ah(async (req, res) => {
    const { rows } = await db.query('SELECT * FROM creators');
    res.json({ creators: rows.map(c => ({
      id: c.id, name: c.name, handle: c.handle, niche: c.niche, country: c.country, plan: c.plan,
      marketingConsent: c.marketing_consent, email: c.email, createdAt: c.created_at })) });
  }));

  // TODO-MANUEL (paiement) : n'active un palier qu'après avoir vérifié le vrai paiement
  // (MonCash, virement, carte…) et colle sa référence dans providerRef.
  router.post('/creators/:id/plan', ah(async (req, res) => {
    const { plan, providerRef } = req.body || {};
    if (!PLAN_KEYS.includes(plan)) return res.status(400).json({ error: 'Palier invalide' });
    const c = (await db.query('SELECT * FROM creators WHERE id = $1', [+req.params.id])).rows[0];
    if (!c) return res.status(404).json({ error: 'Créateur introuvable' });
    await db.query('UPDATE creators SET plan = $2 WHERE id = $1', [c.id, plan]);
    await db.query(
      "UPDATE subscriptions SET status = 'active', provider_ref = $3 WHERE creator_id = $1 AND status = 'pending_payment' AND plan = $2",
      [c.id, plan, providerRef || null]
    );
    res.json({ ok: true });
  }));

  // Escrow
  // TODO-MANUEL (fonds bloqués réels) : « fund » et « release » ne déplacent AUCUN argent, ils enregistrent
  // seulement l'état. Pour de vrais fonds bloqués, connecte un prestataire agréé (ex. Stripe Connect) et
  // appelle son API dans ces deux actions, en stockant sa référence dans providerRef.
  router.get('/escrow', ah(async (req, res) => {
    const missions = (await db.query('SELECT * FROM escrow_missions ORDER BY created_at DESC')).rows;
    const events = (await db.query('SELECT * FROM escrow_events ORDER BY at DESC')).rows;
    res.json({ missions, events });
  }));
  router.post('/escrow', ah(async (req, res) => {
    const b = req.body || {};
    const amount = Number(b.amount);
    const creator = +b.creatorId ? (await db.query('SELECT id FROM creators WHERE id = $1', [+b.creatorId])).rows[0] : null;
    if (!b.title || !(amount > 0) || !creator) return res.status(400).json({ error: 'Titre, montant et créateur valide requis' });
    const { rows } = await db.query(
      `INSERT INTO escrow_missions (title, amount, currency, brand_client_id, creator_id, status)
       VALUES ($1,$2,'USD',$3,$4,'published') RETURNING *`,
      [String(b.title).slice(0, 120), amount, +b.brandClientId || null, +b.creatorId]
    );
    const m = rows[0];
    await log(m.id, 'published');
    res.status(201).json({ mission: m });
  }));
  router.post('/escrow/:id/:action', ah(async (req, res) => {
    const t = T[req.params.action];
    const m = (await db.query('SELECT * FROM escrow_missions WHERE id = $1', [+req.params.id])).rows[0];
    if (!t || !m) return res.status(404).json({ error: 'Introuvable' });
    if (!t[0].includes(m.status)) return res.status(409).json({ error: `Action impossible depuis le statut « ${m.status} »` });

    const ref = (req.body || {}).providerRef;
    const providerRef = ref && ['fund', 'release'].includes(req.params.action) ? String(ref).slice(0, 80) : null;
    const disputeReason = req.params.action === 'dispute' ? String((req.body || {}).reason || '').slice(0, 300) : null;

    const sets = ['status = $2'];
    const params = [m.id, t[1]];
    if (t[2]) { sets.push(`${t[2]} = now()`); }
    if (providerRef) { params.push(providerRef); sets.push(`provider_ref = $${params.length}`); }
    if (disputeReason) { params.push(disputeReason); sets.push(`dispute_reason = $${params.length}`); }
    await db.query(`UPDATE escrow_missions SET ${sets.join(', ')} WHERE id = $1`, params);

    await log(m.id, req.params.action, providerRef || disputeReason);
    res.json({ ok: true, status: t[1] });
  }));

  // TODO-MANUEL (contenu) : le rapport illustratif doit être remplacé par un rapport basé sur tes vraies
  // observations (stats de ta communauté, données officielles des plateformes) avant d'être présenté comme réel.
  router.post('/trends', ah(async (req, res) => {
    const b = req.body || {};
    if (!b.quarter || !Array.isArray(b.items) || !b.items.length) return res.status(400).json({ error: 'Trimestre et items requis' });
    const items = b.items.slice(0, 12).map(i => ({ label: String(i.label || '').slice(0, 120), strength: Math.max(0, Math.min(100, +i.strength || 0)), direction: ['up', 'flat', 'down'].includes(i.direction) ? i.direction : 'flat' }));
    await db.query(
      "INSERT INTO trend_reports (quarter, is_illustrative, published, items) VALUES ($1,false,true,$2)",
      [String(b.quarter).slice(0, 10), JSON.stringify(items)]
    );
    res.status(201).json({ ok: true });
  }));

  return router;
};
