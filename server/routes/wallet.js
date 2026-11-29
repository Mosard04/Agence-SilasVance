// Portefeuille interne Zile Group — recharge via une passerelle réelle déjà
// vérifiée (Stripe/PayPal/MonCash/Natcash), +15% de bonus crédité SEULEMENT
// après confirmation réelle du paiement (voir lib/wallet.js pour la règle d'or).
const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');
const wallet = require('../lib/wallet');
const stripeProvider = require('../lib/payments/stripeProvider');
const paypalProvider = require('../lib/payments/paypalProvider');
const moncashProvider = require('../lib/payments/moncashProvider');
const natcashProvider = require('../lib/payments/natcashProvider');

const router = express.Router();

const BASE_URL = () => (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const MIN_TOPUP_USD = 5;
const HTG_PER_USD = Number(process.env.HTG_PER_USD || 130); // taux affiché, pas une vraie API de change temps réel — voir note ci-dessous

router.get('/', requireAuth, ah(async (req, res) => {
  const w = await wallet.getWallet(req.user.clientId);
  const history = await wallet.getHistory(req.user.clientId);
  res.json({ balanceUsd: Number(w.balance_usd), bonusRate: wallet.BONUS_RATE, history });
}));

async function loadPendingTopup(req, res) {
  const topup = (await db.query(
    'SELECT * FROM wallet_topups WHERE id = $1 AND client_id = $2', [Number(req.params.id), req.user.clientId]
  )).rows[0];
  if (!topup) { res.status(404).json({ error: 'topup_not_found' }); return null; }
  return topup;
}

router.post('/topup/stripe', requireAuth, ah(async (req, res) => {
  const amountUsd = Number(req.body.amountUsd);
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_TOPUP_USD) return res.status(400).json({ error: 'invalid_amount' });
  if (!(await stripeProvider.isConfigured())) return res.status(503).json({ error: 'stripe_not_configured' });

  const topup = (await db.query(
    `INSERT INTO wallet_topups (client_id, provider, amount_usd) VALUES ($1,'stripe',$2) RETURNING *`, [req.user.clientId, amountUsd]
  )).rows[0];
  try {
    const { reference, url } = await stripeProvider.createCheckoutSession({
      amountUsd, currency: 'usd', productName: `Recharge portefeuille Zile Group (+15% bonus) — ${amountUsd} USD`,
      referenceId: `wallet-topup-${topup.id}`, metadata: { purpose: 'wallet_topup', walletTopupId: String(topup.id) },
      successUrl: `${BASE_URL()}/app/app.html?wallet=success`, cancelUrl: `${BASE_URL()}/app/app.html?wallet=cancelled`,
    });
    await db.query('UPDATE wallet_topups SET payment_reference = $2, payment_url = $3 WHERE id = $1', [topup.id, reference, url]);
    res.json({ ok: true, url });
  } catch (err) {
    await wallet.failTopup(topup.id);
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.post('/topup/paypal', requireAuth, ah(async (req, res) => {
  const amountUsd = Number(req.body.amountUsd);
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_TOPUP_USD) return res.status(400).json({ error: 'invalid_amount' });
  if (!(await paypalProvider.isConfigured())) return res.status(503).json({ error: 'paypal_not_configured' });

  const topup = (await db.query(
    `INSERT INTO wallet_topups (client_id, provider, amount_usd) VALUES ($1,'paypal',$2) RETURNING *`, [req.user.clientId, amountUsd]
  )).rows[0];
  try {
    const { reference, approveUrl } = await paypalProvider.createOrder({
      invoiceId: `wallet-topup-${topup.id}`, amountUsd, currency: 'USD',
      returnUrl: `${BASE_URL()}/api/wallet/topup/paypal/${topup.id}/return`, cancelUrl: `${BASE_URL()}/app/app.html?wallet=cancelled`,
    });
    await db.query('UPDATE wallet_topups SET payment_reference = $2, payment_url = $3 WHERE id = $1', [topup.id, reference, approveUrl]);
    res.json({ ok: true, url: approveUrl });
  } catch (err) {
    await wallet.failTopup(topup.id);
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/topup/paypal/:id/return', requireAuth, ah(async (req, res) => {
  const topup = await loadPendingTopup(req, res);
  if (!topup) return;
  if (topup.status !== 'pending') return res.redirect(`${BASE_URL()}/app/app.html?wallet=unknown`);
  try {
    const capture = await paypalProvider.captureOrder(topup.payment_reference);
    if (capture.status === 'COMPLETED') {
      await wallet.completeTopup(topup.id);
      return res.redirect(`${BASE_URL()}/app/app.html?wallet=success`);
    }
    await wallet.failTopup(topup.id);
    return res.redirect(`${BASE_URL()}/app/app.html?wallet=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?wallet=failed`);
  }
}));

// MonCash/Natcash ne traitent qu'en HTG — on convertit le montant USD affiché
// au client en HTG au taux `HTG_PER_USD` (taux affiché manuellement par
// l'agence, PAS une API de change temps réel : aucune source de taux de change
// fiable et gratuite n'a été intégrée ici, mettre à jour .env si le taux bouge).
// Le bonus de 15% reste calculé sur le montant USD d'origine, jamais sur l'HTG.
router.post('/topup/moncash', requireAuth, ah(async (req, res) => {
  const amountUsd = Number(req.body.amountUsd);
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_TOPUP_USD) return res.status(400).json({ error: 'invalid_amount' });
  if (!(await moncashProvider.isConfigured())) return res.status(503).json({ error: 'moncash_not_configured' });

  const topup = (await db.query(
    `INSERT INTO wallet_topups (client_id, provider, amount_usd) VALUES ($1,'moncash',$2) RETURNING *`, [req.user.clientId, amountUsd]
  )).rows[0];
  try {
    const { reference, redirectUrl } = await moncashProvider.createPayment({ invoiceId: `wtu${topup.id}`, amountHtg: amountUsd * HTG_PER_USD });
    await db.query('UPDATE wallet_topups SET payment_reference = $2, payment_url = $3 WHERE id = $1', [topup.id, reference, redirectUrl]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    await wallet.failTopup(topup.id);
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/topup/moncash/:id/return', requireAuth, ah(async (req, res) => {
  const topup = await loadPendingTopup(req, res);
  if (!topup) return;
  if (topup.status !== 'pending') return res.redirect(`${BASE_URL()}/app/app.html?wallet=unknown`);
  try {
    const result = await moncashProvider.verifyPaymentByOrderId(topup.payment_reference);
    if (result.successful) {
      await wallet.completeTopup(topup.id);
      return res.redirect(`${BASE_URL()}/app/app.html?wallet=success`);
    }
    await wallet.failTopup(topup.id);
    return res.redirect(`${BASE_URL()}/app/app.html?wallet=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?wallet=failed`);
  }
}));

router.post('/topup/natcash', requireAuth, ah(async (req, res) => {
  const amountUsd = Number(req.body.amountUsd);
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_TOPUP_USD) return res.status(400).json({ error: 'invalid_amount' });
  if (!(await natcashProvider.isConfigured())) return res.status(503).json({ error: 'natcash_not_configured' });

  const topup = (await db.query(
    `INSERT INTO wallet_topups (client_id, provider, amount_usd) VALUES ($1,'natcash',$2) RETURNING *`, [req.user.clientId, amountUsd]
  )).rows[0];
  const orderNumber = `wtu${topup.id}-${Date.now()}`;
  try {
    const { redirectUrl } = await natcashProvider.createPayment({ orderNumber, amountHtg: amountUsd * HTG_PER_USD });
    await db.query('UPDATE wallet_topups SET payment_reference = $2, payment_url = $3 WHERE id = $1', [topup.id, orderNumber, redirectUrl]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    await wallet.failTopup(topup.id);
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/topup/natcash/:id/return', requireAuth, ah(async (req, res) => {
  const topup = await loadPendingTopup(req, res);
  if (!topup) return;
  if (topup.status !== 'pending') return res.redirect(`${BASE_URL()}/app/app.html?wallet=unknown`);
  try {
    const result = await natcashProvider.verifyPaymentByOrderId(topup.payment_reference);
    if (result.successful) {
      await wallet.completeTopup(topup.id);
      return res.redirect(`${BASE_URL()}/app/app.html?wallet=success`);
    }
    await wallet.failTopup(topup.id);
    return res.redirect(`${BASE_URL()}/app/app.html?wallet=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?wallet=failed`);
  }
}));

module.exports = router;
