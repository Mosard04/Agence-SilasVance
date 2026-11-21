const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requirePartnerAuth } = require('../middleware/partnerAuth');

const router = express.Router();

// Row-level isolation: a partner only ever sees commission events tied to
// their own partnerId — same principle already applied to client data.
router.get('/', requirePartnerAuth, ah(async (req, res) => {
  const partner = (await db.query('SELECT * FROM partners WHERE id = $1', [req.partner.pid])).rows[0];
  if (!partner) return res.status(404).json({ error: 'not_found' });

  const events = (await db.query('SELECT * FROM commission_events WHERE partner_id = $1', [partner.id])).rows;

  const rows = (await Promise.all(events.map(async ev => {
    const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1', [ev.invoice_id])).rows[0];
    if (!invoice) return null;
    const client = (await db.query('SELECT * FROM clients WHERE id = $1', [invoice.client_id])).rows[0];

    const commission = Math.round((Number(invoice.amount) * Number(partner.commission_rate)) / 100 * 100) / 100;

    // Real, honest state machine — never inferred, always derived from the
    // actual invoice status plus whether an admin has recorded a real payout.
    let status;
    if (invoice.status !== 'paid') status = 'pending'; // client hasn't paid yet
    else if (ev.payout_status === 'paid_out') status = 'paid_out'; // partner has been paid
    else status = 'due'; // client paid, partner payout still owed

    return {
      id: ev.id,
      client: client ? client.name : 'Client',
      invoiceCode: invoice.code,
      invoiceAmount: Number(invoice.amount),
      currency: invoice.currency,
      rate: Number(partner.commission_rate),
      commission,
      description: ev.description,
      status,
    };
  }))).filter(Boolean);

  const totals = rows.reduce((acc, r) => {
    if (r.status === 'pending') acc.pending += r.commission;
    if (r.status === 'due') acc.due += r.commission;
    if (r.status === 'paid_out') acc.paidOut += r.commission;
    return acc;
  }, { pending: 0, due: 0, paidOut: 0 });

  res.json({
    partner: { name: partner.name, role: partner.role, department: partner.department, commissionRate: Number(partner.commission_rate) },
    totals,
    rows,
  });
}));

module.exports = router;
