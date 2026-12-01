// Financement réel d'une mission à fonds bloqués par le client-marque (voir
// migrations/035_hub_real_payments.sql, routes/hubAdmin.js pour le contexte
// complet). Le client-marque paie depuis son Espace Client — une fois le
// paiement confirmé par notre flux déjà vérifié (webhook Stripe signé,
// capture PayPal, vérification MonCash/Natcash), la mission passe
// automatiquement 'funded', exactement comme le ferait l'admin manuellement.
//
// La LIBÉRATION des fonds vers le créateur reste entièrement manuelle (voir
// routes/hubAdmin.js) : aucun rail de paiement SORTANT n'existe ici.
const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');
const stripeProvider = require('../lib/payments/stripeProvider');
const paypalProvider = require('../lib/payments/paypalProvider');
const moncashProvider = require('../lib/payments/moncashProvider');
const natcashProvider = require('../lib/payments/natcashProvider');

const router = express.Router();

const BASE_URL = () => (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const HTG_PER_USD = Number(process.env.HTG_PER_USD || 130);

async function loadFundableMission(req, res) {
  const mission = (await db.query(
    'SELECT * FROM escrow_missions WHERE id = $1 AND brand_client_id = $2', [Number(req.params.id), req.user.clientId]
  )).rows[0];
  if (!mission) { res.status(404).json({ error: 'mission_not_found' }); return null; }
  if (mission.status !== 'published') { res.status(409).json({ error: 'not_fundable', message: `Impossible depuis le statut « ${mission.status} ».` }); return null; }
  return mission;
}

router.get('/', requireAuth, ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM escrow_missions WHERE brand_client_id = $1 ORDER BY created_at DESC', [req.user.clientId]);
  res.json(rows);
}));

router.post('/:id/pay/stripe', requireAuth, ah(async (req, res) => {
  const mission = await loadFundableMission(req, res);
  if (!mission) return;
  if (!(await stripeProvider.isConfigured())) return res.status(503).json({ error: 'stripe_not_configured' });
  try {
    const { reference, url } = await stripeProvider.createCheckoutSession({
      amountUsd: Number(mission.amount), currency: mission.currency,
      productName: `Financement mission — ${mission.title}`, referenceId: `escrow-${mission.id}`,
      metadata: { purpose: 'escrow_fund', missionId: String(mission.id) },
      successUrl: `${BASE_URL()}/app/app.html?escrow=success`, cancelUrl: `${BASE_URL()}/app/app.html?escrow=cancelled`,
    });
    await db.query('UPDATE escrow_missions SET payment_provider = $2, payment_url = $3 WHERE id = $1', [mission.id, 'stripe', url]);
    res.json({ ok: true, url, reference });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.post('/:id/pay/paypal', requireAuth, ah(async (req, res) => {
  const mission = await loadFundableMission(req, res);
  if (!mission) return;
  if (!(await paypalProvider.isConfigured())) return res.status(503).json({ error: 'paypal_not_configured' });
  try {
    const { reference, approveUrl } = await paypalProvider.createOrder({
      invoiceId: `escrow-${mission.id}`, amountUsd: Number(mission.amount), currency: mission.currency,
      returnUrl: `${BASE_URL()}/api/escrow/${mission.id}/pay/paypal/return`, cancelUrl: `${BASE_URL()}/app/app.html?escrow=cancelled`,
    });
    await db.query('UPDATE escrow_missions SET payment_provider = $2, payment_url = $3, provider_ref = $4 WHERE id = $1', [mission.id, 'paypal', approveUrl, reference]);
    res.json({ ok: true, url: approveUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/:id/pay/paypal/return', requireAuth, ah(async (req, res) => {
  const mission = (await db.query('SELECT * FROM escrow_missions WHERE id = $1 AND brand_client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!mission || mission.status !== 'published' || mission.payment_provider !== 'paypal') return res.redirect(`${BASE_URL()}/app/app.html?escrow=unknown`);
  try {
    const capture = await paypalProvider.captureOrder(mission.provider_ref);
    if (capture.status === 'COMPLETED') {
      await db.query("UPDATE escrow_missions SET status = 'funded', funded_at = now() WHERE id = $1", [mission.id]);
      await db.query("INSERT INTO escrow_events (escrow_id, type, actor_role, note) VALUES ($1,'fund','brand',$2)", [mission.id, mission.provider_ref]);
      return res.redirect(`${BASE_URL()}/app/app.html?escrow=success`);
    }
    return res.redirect(`${BASE_URL()}/app/app.html?escrow=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?escrow=failed`);
  }
}));

router.post('/:id/pay/moncash', requireAuth, ah(async (req, res) => {
  const mission = await loadFundableMission(req, res);
  if (!mission) return;
  if (!(await moncashProvider.isConfigured())) return res.status(503).json({ error: 'moncash_not_configured' });
  try {
    const { reference, redirectUrl } = await moncashProvider.createPayment({ invoiceId: `escrow${mission.id}`, amountHtg: Number(mission.amount) * HTG_PER_USD });
    await db.query('UPDATE escrow_missions SET payment_provider = $2, payment_url = $3, provider_ref = $4 WHERE id = $1', [mission.id, 'moncash', redirectUrl, reference]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/:id/pay/moncash/return', requireAuth, ah(async (req, res) => {
  const mission = (await db.query('SELECT * FROM escrow_missions WHERE id = $1 AND brand_client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!mission || mission.status !== 'published' || mission.payment_provider !== 'moncash') return res.redirect(`${BASE_URL()}/app/app.html?escrow=unknown`);
  try {
    const result = await moncashProvider.verifyPaymentByOrderId(mission.provider_ref);
    if (result.successful) {
      await db.query("UPDATE escrow_missions SET status = 'funded', funded_at = now() WHERE id = $1", [mission.id]);
      await db.query("INSERT INTO escrow_events (escrow_id, type, actor_role, note) VALUES ($1,'fund','brand',$2)", [mission.id, mission.provider_ref]);
      return res.redirect(`${BASE_URL()}/app/app.html?escrow=success`);
    }
    return res.redirect(`${BASE_URL()}/app/app.html?escrow=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?escrow=failed`);
  }
}));

router.post('/:id/pay/natcash', requireAuth, ah(async (req, res) => {
  const mission = await loadFundableMission(req, res);
  if (!mission) return;
  if (!(await natcashProvider.isConfigured())) return res.status(503).json({ error: 'natcash_not_configured' });
  const orderNumber = `escrow${mission.id}-${Date.now()}`;
  try {
    const { redirectUrl } = await natcashProvider.createPayment({ orderNumber, amountHtg: Number(mission.amount) * HTG_PER_USD });
    await db.query('UPDATE escrow_missions SET payment_provider = $2, payment_url = $3, provider_ref = $4 WHERE id = $1', [mission.id, 'natcash', redirectUrl, orderNumber]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/:id/pay/natcash/return', requireAuth, ah(async (req, res) => {
  const mission = (await db.query('SELECT * FROM escrow_missions WHERE id = $1 AND brand_client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!mission || mission.status !== 'published' || mission.payment_provider !== 'natcash') return res.redirect(`${BASE_URL()}/app/app.html?escrow=unknown`);
  try {
    const result = await natcashProvider.verifyPaymentByOrderId(mission.provider_ref);
    if (result.successful) {
      await db.query("UPDATE escrow_missions SET status = 'funded', funded_at = now() WHERE id = $1", [mission.id]);
      await db.query("INSERT INTO escrow_events (escrow_id, type, actor_role, note) VALUES ($1,'fund','brand',$2)", [mission.id, mission.provider_ref]);
      return res.redirect(`${BASE_URL()}/app/app.html?escrow=success`);
    }
    return res.redirect(`${BASE_URL()}/app/app.html?escrow=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?escrow=failed`);
  }
}));

module.exports = router;
