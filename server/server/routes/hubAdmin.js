// Creator Hub — API côté admin (toi). Monté sur /api/admin-hub, protégé par TON middleware admin.
const express = require('express');
const db = require('../db');
const { PLAN_KEYS } = require('../config/hubConfig');

const now = () => new Date().toISOString();
const log = (escrowId, type, note) =>
  db.get('escrow_events').push({ id: db.nextId('escrow_events'), escrowId, type, actorRole: 'admin', note: note || '', at: now() }).write();

// Transitions autorisées : action -> [statuts de départ, statut d'arrivée, champ date]
const T = {
  fund: [['published'], 'funded', 'fundedAt'],
  validate: [['delivered'], 'validated', 'validatedAt'],
  release: [['validated'], 'released', 'releasedAt'],
  dispute: [['funded', 'delivered'], 'disputed', null],
  cancel: [['published'], 'cancelled', null],
};

module.exports = function (requireAdmin) {
  if (typeof requireAdmin !== 'function') throw new Error('hubAdmin: middleware admin manquant (voir server.js)');
  const router = express.Router();
  router.use(requireAdmin);

  // Base créateurs (e-mail visible seulement si consentement marketing donné)
  router.get('/creators', (req, res) => res.json({ creators: db.get('creators').value().map(c => ({
    id: c.id, name: c.name, handle: c.handle, niche: c.niche, country: c.country, plan: c.plan,
    marketingConsent: c.marketingConsent, email: c.email, createdAt: c.createdAt })) }));

  // TODO-MANUEL (paiement) : n'active un palier qu'après avoir vérifié le vrai paiement
  // (MonCash, virement, carte…) et colle sa référence dans providerRef.
  router.post('/creators/:id/plan', (req, res) => {
    const { plan, providerRef } = req.body || {};
    if (!PLAN_KEYS.includes(plan)) return res.status(400).json({ error: 'Palier invalide' });
    const c = db.get('creators').find({ id: +req.params.id }).value();
    if (!c) return res.status(404).json({ error: 'Créateur introuvable' });
    db.get('creators').find({ id: c.id }).assign({ plan }).write();
    db.get('subscriptions').filter({ creatorId: c.id, status: 'pending_payment' }).each(s => { s.status = 'active'; s.providerRef = providerRef || null; }).value();
    db.write();
    res.json({ ok: true });
  });

  // Escrow
  // TODO-MANUEL (fonds bloqués réels) : « fund » et « release » ne déplacent AUCUN argent, ils enregistrent
  // seulement l'état. Pour de vrais fonds bloqués, connecte un prestataire agréé (ex. Stripe Connect) et
  // appelle son API dans ces deux actions, en stockant sa référence dans providerRef.
  router.get('/escrow', (req, res) => res.json({ missions: db.get('escrow_missions').value(), events: db.get('escrow_events').value() }));
  router.post('/escrow', (req, res) => {
    const b = req.body || {};
    const amount = Number(b.amount);
    if (!b.title || !(amount > 0) || !db.get('creators').find({ id: +b.creatorId }).value()) return res.status(400).json({ error: 'Titre, montant et créateur valide requis' });
    const m = { id: db.nextId('escrow_missions'), title: String(b.title).slice(0, 120), amount, currency: 'USD', brandClientId: +b.brandClientId || null,
      creatorId: +b.creatorId, status: 'published', deliverableUrl: null, disputeReason: null, providerRef: null, createdAt: now() };
    db.get('escrow_missions').push(m).write();
    log(m.id, 'published');
    res.status(201).json({ mission: m });
  });
  router.post('/escrow/:id/:action', (req, res) => {
    const t = T[req.params.action], m = db.get('escrow_missions').find({ id: +req.params.id }).value();
    if (!t || !m) return res.status(404).json({ error: 'Introuvable' });
    if (!t[0].includes(m.status)) return res.status(409).json({ error: `Action impossible depuis le statut « ${m.status} »` });
    const patch = { status: t[1] };
    if (t[2]) patch[t[2]] = now();
    const ref = (req.body || {}).providerRef;
    if (ref && ['fund', 'release'].includes(req.params.action)) patch.providerRef = String(ref).slice(0, 80); // référence du vrai paiement
    if (req.params.action === 'dispute') patch.disputeReason = String((req.body || {}).reason || '').slice(0, 300);
    db.get('escrow_missions').find({ id: m.id }).assign(patch).write();
    log(m.id, req.params.action, ref || patch.disputeReason);
    res.json({ ok: true, status: t[1] });
  });

  // TODO-MANUEL (contenu) : le rapport illustratif doit être remplacé par un rapport basé sur tes vraies
  // observations (stats de ta communauté, données officielles des plateformes) avant d'être présenté comme réel.
  // Rapport de tendances : publier un rapport basé sur de vraies observations
  router.post('/trends', (req, res) => {
    const b = req.body || {};
    if (!b.quarter || !Array.isArray(b.items) || !b.items.length) return res.status(400).json({ error: 'Trimestre et items requis' });
    const items = b.items.slice(0, 12).map(i => ({ label: String(i.label || '').slice(0, 120), strength: Math.max(0, Math.min(100, +i.strength || 0)), direction: ['up', 'flat', 'down'].includes(i.direction) ? i.direction : 'flat' }));
    db.get('trend_reports').push({ id: db.nextId('trend_reports'), quarter: String(b.quarter).slice(0, 10), isIllustrative: false, published: true, items, createdAt: now() }).write();
    res.status(201).json({ ok: true });
  });

  return router;
};
