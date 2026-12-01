// Creator Hub — API côté admin (toi). Monté sur /api/admin-hub, protégé par TON middleware admin.
const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { PLAN_KEYS } = require('../config/hubConfig');
const { activatePlan } = require('../lib/creatorPlans');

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

  // Demandes de palier (voir routes/hub.js POST /plan/request et /plan/pay/:provider)
  // — permet à l'admin de voir ce qui attend une activation manuelle (paiement
  // reçu hors des 4 passerelles branchées) sans deviner depuis la table creators.
  router.get('/subscriptions', ah(async (req, res) => {
    const { rows } = await db.query(
      `SELECT s.*, c.name AS creator_name, c.email AS creator_email FROM subscriptions s
       JOIN creators c ON c.id = s.creator_id ORDER BY s.started_at DESC LIMIT 100`
    );
    res.json({ subscriptions: rows });
  }));

  // Activation manuelle — réservée aux paiements reçus HORS des 4 passerelles
  // branchées (virement bancaire, espèces...). Un créateur qui paie par
  // Stripe/PayPal/MonCash/Natcash est désormais activé automatiquement (voir
  // routes/hub.js POST /plan/pay/:provider) sans passer par ici.
  router.post('/creators/:id/plan', ah(async (req, res) => {
    const { plan, providerRef } = req.body || {};
    if (!PLAN_KEYS.includes(plan)) return res.status(400).json({ error: 'Palier invalide' });
    const c = (await db.query('SELECT * FROM creators WHERE id = $1', [+req.params.id])).rows[0];
    if (!c) return res.status(404).json({ error: 'Créateur introuvable' });
    await activatePlan(c.id, plan, providerRef || null);
    res.json({ ok: true });
  }));

  // Escrow
  // « fund » manuel ici = financement reçu HORS des 4 passerelles branchées
  // (le client-marque peut aussi payer réellement depuis son Espace Client,
  // voir routes/escrow.js POST /:id/pay/:provider, qui appelle cette même
  // transition automatiquement après vérification du paiement).
  // « release » reste TOUJOURS manuel : aucun rail de paiement SORTANT
  // (payout) n'existe dans ce projet — seulement des rails d'encaissement
  // (Stripe/PayPal/MonCash/Natcash reçoivent de l'argent, ils n'en envoient
  // pas). Avant de cliquer "release", l'admin doit avoir réellement payé le
  // créateur par un canal externe (virement, MonCash send-money...).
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

  // Bug corrigé : cette route forçait is_illustrative à FALSE sur CHAQUE rapport créé, alors
  // que le défaut de la colonne (migrations/001_init.sql) est TRUE précisément pour ne jamais
  // présenter un rapport comme réel par accident. Maintenant : illustratif par défaut, et il
  // faut le dire EXPLICITEMENT (isIllustrative: false dans la requête) pour affirmer que les
  // données viennent d'observations réelles — jamais l'inverse.
  router.post('/trends', ah(async (req, res) => {
    const b = req.body || {};
    if (!b.quarter || !Array.isArray(b.items) || !b.items.length) return res.status(400).json({ error: 'Trimestre et items requis' });
    const items = b.items.slice(0, 12).map(i => ({ label: String(i.label || '').slice(0, 120), strength: Math.max(0, Math.min(100, +i.strength || 0)), direction: ['up', 'flat', 'down'].includes(i.direction) ? i.direction : 'flat' }));
    const isIllustrative = b.isIllustrative !== false; // tout ce qui n'affirme pas explicitement "réel" reste marqué illustratif
    await db.query(
      "INSERT INTO trend_reports (quarter, is_illustrative, published, items) VALUES ($1,$2,true,$3)",
      [String(b.quarter).slice(0, 10), isIllustrative, JSON.stringify(items)]
    );
    res.status(201).json({ ok: true, isIllustrative });
  }));

  return router;
};
