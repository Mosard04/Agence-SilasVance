// Pages de dons publiques (voir migrations/040_donations.sql) — réutilise les
// 4 passerelles de paiement réelles déjà construites. Même discipline que
// routes/escrow.js : jamais "payé" sur la foi d'une redirection, toujours une
// vérification serveur avant de marquer un don complété.
const express = require('express');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const { z } = require('zod');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { formLimiter } = require('../middleware/rateLimiters');
const stripeProvider = require('../lib/payments/stripeProvider');
const paypalProvider = require('../lib/payments/paypalProvider');
const moncashProvider = require('../lib/payments/moncashProvider');
const natcashProvider = require('../lib/payments/natcashProvider');

const router = express.Router();

const BASE_URL = () => (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const HTG_PER_USD = Number(process.env.HTG_PER_USD || 130);
const MIN_DONATION_USD = 1;

const CTRL = new RegExp('[\u0000-\u001f\u007f]', 'g');
const line = (v, n) => (typeof v === 'string' ? v.replace(CTRL, '').trim().slice(0, n) : '');

router.get('/pages/:slug', ah(async (req, res) => {
  const page = (await db.query(
    "SELECT id, slug, title, description, cover_image_url, suggested_amounts_usd FROM donation_pages WHERE slug = $1 AND status = 'published'", [req.params.slug]
  )).rows[0];
  if (!page) return res.status(404).json({ error: 'not_found' });
  res.json(page);
}));

const DonationSchema = z.object({
  donorName: z.string().max(1000).optional().default(''),
  donorEmail: z.string().max(1000).optional().default(''),
  amountUsd: z.number().optional(),
});

async function createDonation(req, res, provider) {
  const page = (await db.query("SELECT * FROM donation_pages WHERE slug = $1 AND status = 'published'", [req.params.slug])).rows[0];
  if (!page) return { error: res.status(404).json({ error: 'not_found' }) };

  const parsed = DonationSchema.safeParse(req.body);
  const donorEmail = line(parsed.success ? parsed.data.donorEmail : '', 254).toLowerCase();
  const amountUsd = parsed.success ? Number(parsed.data.amountUsd) : NaN;
  if (!donorEmail || !/^[^\s@]{1,64}@[^\s@.]{1,190}(\.[^\s@.]{1,63}){1,5}$/.test(donorEmail)) {
    return { error: res.status(400).json({ error: 'invalid_email' }) };
  }
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_DONATION_USD) {
    return { error: res.status(400).json({ error: 'invalid_amount' }) };
  }

  const receiptToken = crypto.randomBytes(24).toString('hex');
  const donation = (await db.query(
    `INSERT INTO donations (donation_page_id, donor_name, donor_email, amount_usd, receipt_token) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [page.id, line(parsed.success ? parsed.data.donorName : '', 100), donorEmail, amountUsd, receiptToken]
  )).rows[0];
  return { page, donation };
}

router.post('/:slug/pay/stripe', formLimiter, ah(async (req, res) => {
  const { error, page, donation } = await createDonation(req, res, 'stripe');
  if (error) return;
  if (!(await stripeProvider.isConfigured())) return res.status(503).json({ error: 'stripe_not_configured' });
  try {
    const { reference, url } = await stripeProvider.createCheckoutSession({
      amountUsd: Number(donation.amount_usd), currency: 'usd', productName: `Don — ${page.title}`,
      referenceId: `donation-${donation.id}`, metadata: { purpose: 'donation', donationId: String(donation.id) },
      successUrl: `${BASE_URL()}/don.html?slug=${page.slug}&donation=success&receipt=${donation.receipt_token}`, cancelUrl: `${BASE_URL()}/don.html?slug=${page.slug}&donation=cancelled`,
    });
    await db.query('UPDATE donations SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [donation.id, 'stripe', reference, url]);
    res.json({ ok: true, url });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.post('/:slug/pay/paypal', formLimiter, ah(async (req, res) => {
  const { error, page, donation } = await createDonation(req, res, 'paypal');
  if (error) return;
  if (!(await paypalProvider.isConfigured())) return res.status(503).json({ error: 'paypal_not_configured' });
  try {
    const { reference, approveUrl } = await paypalProvider.createOrder({
      invoiceId: `donation-${donation.id}`, amountUsd: Number(donation.amount_usd), currency: 'USD',
      returnUrl: `${BASE_URL()}/api/donations/${donation.id}/pay/paypal/return`, cancelUrl: `${BASE_URL()}/don.html?slug=${page.slug}&donation=cancelled`,
    });
    await db.query('UPDATE donations SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [donation.id, 'paypal', reference, approveUrl]);
    res.json({ ok: true, url: approveUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/:id/pay/paypal/return', ah(async (req, res) => {
  const donation = (await db.query('SELECT d.*, p.slug FROM donations d JOIN donation_pages p ON p.id = d.donation_page_id WHERE d.id = $1', [Number(req.params.id)])).rows[0];
  if (!donation || donation.status !== 'pending' || donation.payment_provider !== 'paypal') return res.redirect(`${BASE_URL()}/don.html?donation=unknown`);
  try {
    const capture = await paypalProvider.captureOrder(donation.payment_reference);
    if (capture.status === 'COMPLETED') {
      await db.query("UPDATE donations SET status = 'completed', completed_at = now() WHERE id = $1", [donation.id]);
      return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=success&receipt=${donation.receipt_token}`);
    }
    return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=failed`);
  }
}));

router.post('/:slug/pay/moncash', formLimiter, ah(async (req, res) => {
  const { error, page, donation } = await createDonation(req, res, 'moncash');
  if (error) return;
  if (!(await moncashProvider.isConfigured())) return res.status(503).json({ error: 'moncash_not_configured' });
  try {
    const { reference, redirectUrl } = await moncashProvider.createPayment({ invoiceId: `don${donation.id}`, amountHtg: Number(donation.amount_usd) * HTG_PER_USD });
    await db.query('UPDATE donations SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [donation.id, 'moncash', reference, redirectUrl]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/:id/pay/moncash/return', ah(async (req, res) => {
  const donation = (await db.query('SELECT d.*, p.slug FROM donations d JOIN donation_pages p ON p.id = d.donation_page_id WHERE d.id = $1', [Number(req.params.id)])).rows[0];
  if (!donation || donation.status !== 'pending' || donation.payment_provider !== 'moncash') return res.redirect(`${BASE_URL()}/don.html?donation=unknown`);
  try {
    const result = await moncashProvider.verifyPaymentByOrderId(donation.payment_reference);
    if (result.successful) {
      await db.query("UPDATE donations SET status = 'completed', completed_at = now() WHERE id = $1", [donation.id]);
      return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=success&receipt=${donation.receipt_token}`);
    }
    return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=failed`);
  }
}));

router.post('/:slug/pay/natcash', formLimiter, ah(async (req, res) => {
  const { error, page, donation } = await createDonation(req, res, 'natcash');
  if (error) return;
  if (!(await natcashProvider.isConfigured())) return res.status(503).json({ error: 'natcash_not_configured' });
  const orderNumber = `don${donation.id}-${Date.now()}`;
  try {
    const { redirectUrl } = await natcashProvider.createPayment({ orderNumber, amountHtg: Number(donation.amount_usd) * HTG_PER_USD });
    await db.query('UPDATE donations SET payment_provider = $2, payment_reference = $3, payment_url = $4 WHERE id = $1', [donation.id, 'natcash', orderNumber, redirectUrl]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/:id/pay/natcash/return', ah(async (req, res) => {
  const donation = (await db.query('SELECT d.*, p.slug FROM donations d JOIN donation_pages p ON p.id = d.donation_page_id WHERE d.id = $1', [Number(req.params.id)])).rows[0];
  if (!donation || donation.status !== 'pending' || donation.payment_provider !== 'natcash') return res.redirect(`${BASE_URL()}/don.html?donation=unknown`);
  try {
    const result = await natcashProvider.verifyPaymentByOrderId(donation.payment_reference);
    if (result.successful) {
      await db.query("UPDATE donations SET status = 'completed', completed_at = now() WHERE id = $1", [donation.id]);
      return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=success&receipt=${donation.receipt_token}`);
    }
    return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/don.html?slug=${donation.slug}&donation=failed`);
  }
}));

// Reçu PDF — accès par jeton personnel (comme les lead magnets), jamais une
// liste publique de dons consultable par id séquentiel.
router.get('/receipt/:token', ah(async (req, res) => {
  const donation = (await db.query(
    `SELECT d.*, p.title AS page_title FROM donations d JOIN donation_pages p ON p.id = d.donation_page_id
     WHERE d.receipt_token = $1 AND d.status = 'completed'`, [req.params.token]
  )).rows[0];
  if (!donation) return res.status(404).send('Reçu introuvable.');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="recu-don-${donation.id}.pdf"`);
  const doc = new PDFDocument({ margin: 56 });
  doc.pipe(res);
  doc.fillColor('#12151c').fontSize(20).font('Helvetica-Bold').text('Zile Group');
  doc.fillColor('#666666').fontSize(10).font('Helvetica').text('Reçu de don');
  doc.moveDown(1.6);
  doc.moveTo(56, doc.y).lineTo(539, doc.y).strokeColor('#e0e0e0').stroke();
  doc.moveDown(1);
  doc.fillColor('#12151c').fontSize(16).font('Helvetica-Bold').text(`Reçu — Don #${donation.id}`);
  doc.moveDown(0.8);
  doc.fontSize(11).font('Helvetica');
  [['Campagne', donation.page_title], ['Donateur', donation.donor_name || donation.donor_email],
    ['E-mail', donation.donor_email], ['Date', new Date(donation.completed_at).toISOString().slice(0, 10)]].forEach(([label, value]) => {
    doc.fillColor('#8a90a6').text(label, { continued: true, width: 160 });
    doc.fillColor('#12151c').text('   ' + value);
  });
  doc.moveDown(1.4);
  doc.moveTo(56, doc.y).lineTo(539, doc.y).strokeColor('#e0e0e0').stroke();
  doc.moveDown(1.4);
  doc.fontSize(12).fillColor('#8a90a6').text('Montant du don');
  doc.fontSize(26).font('Helvetica-Bold').fillColor('#12151c').text(`${Number(donation.amount_usd).toFixed(2)} USD`);
  doc.moveDown(3);
  doc.fontSize(9).fillColor('#999999').font('Helvetica').text('Document généré automatiquement par Zile Group — à conserver comme preuve de don.', { align: 'left' });
  doc.end();
}));

module.exports = router;
