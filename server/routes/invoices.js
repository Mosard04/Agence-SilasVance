const express = require('express');
const PDFDocument = require('pdfkit');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');
const stripeProvider = require('../lib/payments/stripeProvider');
const paypalProvider = require('../lib/payments/paypalProvider');
const moncashProvider = require('../lib/payments/moncashProvider');
const natcashProvider = require('../lib/payments/natcashProvider');
const wallet = require('../lib/wallet');

const router = express.Router();

const BASE_URL = () => (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

// Charge UNE facture appartenant bien au client connecté (jamais une autre —
// req.user.clientId vient du JWT signé, jamais d'une valeur fournie par le
// client) et refuse si déjà payée (pas de double paiement possible).
async function loadPayableInvoice(req, res) {
  const invoice = (await db.query(
    "SELECT * FROM invoices WHERE id = $1 AND client_id = $2", [Number(req.params.id), req.user.clientId]
  )).rows[0];
  if (!invoice) { res.status(404).json({ error: 'invoice_not_found' }); return null; }
  if (invoice.status === 'paid') { res.status(409).json({ error: 'already_paid' }); return null; }
  return invoice;
}

router.post('/:id/pay/stripe', requireAuth, ah(async (req, res) => {
  const invoice = await loadPayableInvoice(req, res);
  if (!invoice) return;
  if (!(await stripeProvider.isConfigured())) return res.status(503).json({ error: 'stripe_not_configured' });

  let reference, url;
  try {
    ({ reference, url } = await stripeProvider.createCheckoutSession({
      amountUsd: Number(invoice.amount), currency: invoice.currency,
      productName: `Facture ${invoice.code} — Zile Group`, referenceId: invoice.id,
      metadata: { invoiceId: String(invoice.id) },
      successUrl: `${BASE_URL()}/app/app.html?payment=success`,
      cancelUrl: `${BASE_URL()}/app/app.html?payment=cancelled`,
    }));
  } catch (err) {
    // Erreur réelle de l'API Stripe (clé invalide, etc.) — jamais un 500
    // opaque : le client/admin doit savoir que c'est la passerelle, pas un bug.
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
  await db.query('UPDATE invoices SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [invoice.id, 'stripe', reference, url]);
  await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'stripe','session_created',$2)`, [invoice.id, JSON.stringify({ sessionId: reference })]);
  res.json({ ok: true, url });
}));

router.post('/:id/pay/paypal', requireAuth, ah(async (req, res) => {
  const invoice = await loadPayableInvoice(req, res);
  if (!invoice) return;
  if (!(await paypalProvider.isConfigured())) return res.status(503).json({ error: 'paypal_not_configured' });

  let reference, approveUrl;
  try {
    ({ reference, approveUrl } = await paypalProvider.createOrder({
      invoiceId: invoice.id, amountUsd: Number(invoice.amount), currency: invoice.currency,
      returnUrl: `${BASE_URL()}/api/invoices/${invoice.id}/pay/paypal/return`,
      cancelUrl: `${BASE_URL()}/app/app.html?payment=cancelled`,
    }));
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
  await db.query('UPDATE invoices SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [invoice.id, 'paypal', reference, approveUrl]);
  await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'paypal','order_created',$2)`, [invoice.id, JSON.stringify({ orderId: reference })]);
  res.json({ ok: true, url: approveUrl });
}));

// PayPal redirige le NAVIGATEUR ici après approbation (GET, pas d'appel API
// depuis notre JS) — le cookie de session suit la redirection normalement.
// La capture ici est le SEUL moment où l'argent change réellement de mains :
// une simple redirection de retour ne prouve jamais un paiement à elle seule.
router.get('/:id/pay/paypal/return', requireAuth, ah(async (req, res) => {
  const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1 AND client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!invoice || invoice.status === 'paid' || invoice.payment_provider !== 'paypal') {
    return res.redirect(`${BASE_URL()}/app/app.html?payment=unknown`);
  }
  try {
    const capture = await paypalProvider.captureOrder(invoice.payment_reference);
    await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'paypal','order_captured',$2)`, [invoice.id, JSON.stringify(capture)]);
    if (capture.status === 'COMPLETED') {
      await db.query("UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1", [invoice.id]);
      return res.redirect(`${BASE_URL()}/app/app.html?payment=success`);
    }
    return res.redirect(`${BASE_URL()}/app/app.html?payment=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?payment=failed`);
  }
}));

// MonCash traite en Gourdes (HTG) — pas de conversion de devise inventée ici :
// seules les factures déjà émises en HTG peuvent passer par MonCash.
router.post('/:id/pay/moncash', requireAuth, ah(async (req, res) => {
  const invoice = await loadPayableInvoice(req, res);
  if (!invoice) return;
  if (invoice.currency !== 'HTG') return res.status(400).json({ error: 'moncash_requires_htg' });
  if (!(await moncashProvider.isConfigured())) return res.status(503).json({ error: 'moncash_not_configured' });

  let reference, redirectUrl;
  try {
    ({ reference, redirectUrl } = await moncashProvider.createPayment({ invoiceId: invoice.id, amountHtg: Number(invoice.amount) }));
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
  await db.query('UPDATE invoices SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [invoice.id, 'moncash', reference, redirectUrl]);
  await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'moncash','payment_created',$2)`, [invoice.id, JSON.stringify({ orderId: reference })]);
  res.json({ ok: true, url: redirectUrl });
}));

// MonCash redirige le navigateur de retour sans paramètre fiable de succès —
// on vérifie TOUJOURS nous-mêmes via RetrieveOrderPayment avant de marquer payé.
router.get('/:id/pay/moncash/return', requireAuth, ah(async (req, res) => {
  const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1 AND client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!invoice || invoice.status === 'paid' || invoice.payment_provider !== 'moncash') {
    return res.redirect(`${BASE_URL()}/app/app.html?payment=unknown`);
  }
  try {
    const result = await moncashProvider.verifyPaymentByOrderId(invoice.payment_reference);
    await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'moncash','verified',$2)`, [invoice.id, JSON.stringify(result.raw)]);
    if (result.successful) {
      await db.query("UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1", [invoice.id]);
      return res.redirect(`${BASE_URL()}/app/app.html?payment=success`);
    }
    return res.redirect(`${BASE_URL()}/app/app.html?payment=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?payment=failed`);
  }
}));

// Natcash, comme MonCash, ne traite qu'en HTG — même garde-fou, aucune
// conversion de devise inventée ici.
router.post('/:id/pay/natcash', requireAuth, ah(async (req, res) => {
  const invoice = await loadPayableInvoice(req, res);
  if (!invoice) return;
  if (invoice.currency !== 'HTG') return res.status(400).json({ error: 'natcash_requires_htg' });
  if (!(await natcashProvider.isConfigured())) return res.status(503).json({ error: 'natcash_not_configured' });

  const orderNumber = `inv${invoice.id}-${Date.now()}`;
  let redirectUrl;
  try {
    ({ redirectUrl } = await natcashProvider.createPayment({ orderNumber, amountHtg: Number(invoice.amount) }));
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
  await db.query('UPDATE invoices SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [invoice.id, 'natcash', orderNumber, redirectUrl]);
  await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'natcash','payment_created',$2)`, [invoice.id, JSON.stringify({ orderNumber })]);
  res.json({ ok: true, url: redirectUrl });
}));

// Même principe que MonCash : la redirection de retour ne prouve jamais rien,
// on vérifie nous-mêmes via checkTransaction avant de marquer payé.
router.get('/:id/pay/natcash/return', requireAuth, ah(async (req, res) => {
  const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1 AND client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!invoice || invoice.status === 'paid' || invoice.payment_provider !== 'natcash') {
    return res.redirect(`${BASE_URL()}/app/app.html?payment=unknown`);
  }
  try {
    const result = await natcashProvider.verifyPaymentByOrderId(invoice.payment_reference);
    await db.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'natcash','verified',$2)`, [invoice.id, JSON.stringify(result.raw)]);
    if (result.successful) {
      await db.query("UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1", [invoice.id]);
      return res.redirect(`${BASE_URL()}/app/app.html?payment=success`);
    }
    return res.redirect(`${BASE_URL()}/app/app.html?payment=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/app/app.html?payment=failed`);
  }
}));

// Paiement depuis le solde du portefeuille interne (voir lib/wallet.js) — pas
// de passerelle externe ici, débit immédiat si le solde est suffisant.
router.post('/:id/pay/wallet', requireAuth, ah(async (req, res) => {
  const invoice = await loadPayableInvoice(req, res);
  if (!invoice) return;
  try {
    await wallet.spendOnInvoice(req.user.clientId, invoice);
  } catch (err) {
    if (err.code === 'insufficient_balance') return res.status(409).json({ error: 'insufficient_balance' });
    throw err;
  }
  res.json({ ok: true });
}));

router.get('/:id/pdf', requireAuth, ah(async (req, res) => {
  const invoice = (await db.query(
    'SELECT * FROM invoices WHERE id = $1 AND client_id = $2', [Number(req.params.id), req.user.clientId]
  )).rows[0];

  if (!invoice) return res.status(404).send('Facture introuvable.');

  const client = (await db.query('SELECT * FROM clients WHERE id = $1', [invoice.client_id])).rows[0];

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.code}.pdf"`);

  const doc = new PDFDocument({ margin: 56 });
  doc.pipe(res);

  const statusLabel = { paid: 'Payée', pending: 'En attente', late: 'En retard' }[invoice.status] || invoice.status;

  // Header
  doc.fillColor('#12151c').fontSize(20).font('Helvetica-Bold').text('Zile Group');
  doc.fillColor('#666666').fontSize(10).font('Helvetica')
    .text('Marketing digital & automatisation IA — Haïti');
  doc.moveDown(1.6);

  doc.moveTo(56, doc.y).lineTo(539, doc.y).strokeColor('#e0e0e0').stroke();
  doc.moveDown(1);

  // Title
  doc.fillColor('#12151c').fontSize(16).font('Helvetica-Bold').text(`Facture ${invoice.code}`);
  doc.moveDown(0.8);

  // Meta table
  doc.fontSize(11).font('Helvetica');
  const dueDate = invoice.due_date ? new Date(invoice.due_date).toISOString().slice(0, 10) : '—';
  const kindLabel = { deposit: 'Acompte', balance: 'Solde' }[invoice.kind];
  const rows = [
    ['Client', client.name],
    ["Date d'échéance", dueDate],
    ['Statut', statusLabel],
  ];
  // Acompte/solde (cahier des charges : acompte systématique de 40-50% à la
  // signature) — toujours explicite sur la facture, jamais un simple montant
  // sans contexte qui laisserait croire que c'est la totalité du contrat.
  if (kindLabel) {
    rows.push(['Type', `${kindLabel} (${invoice.deposit_pct}%) sur un contrat de ${Number(invoice.contract_total_usd).toFixed(2)} ${invoice.currency}`]);
  }
  rows.forEach(([label, value]) => {
    doc.fillColor('#8a90a6').text(label, { continued: true, width: 160 });
    doc.fillColor('#12151c').text('   ' + value);
  });

  doc.moveDown(1.4);
  doc.moveTo(56, doc.y).lineTo(539, doc.y).strokeColor('#e0e0e0').stroke();
  doc.moveDown(1.4);

  // Amount
  doc.fontSize(12).fillColor('#8a90a6').text('Montant dû');
  doc.fontSize(26).font('Helvetica-Bold').fillColor('#12151c')
    .text(`${Number(invoice.amount).toFixed(2)} ${invoice.currency}`);

  doc.moveDown(3);
  doc.fontSize(9).fillColor('#999999').font('Helvetica')
    .text('Document généré automatiquement par l\'Espace Client Zile Group.', { align: 'left' });

  doc.end();
}));

module.exports = router;
