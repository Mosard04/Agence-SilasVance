const express = require('express');
const db = require('../db');
const { requirePartnerAuth } = require('../middleware/partnerAuth');

const router = express.Router();

// Row-level isolation: a partner only ever sees commission events tied to
// their own partnerId — same principle already applied to client data.
router.get('/', requirePartnerAuth, (req, res) => {
  const partner = db.get('partners').find({ id: req.partner.pid }).value();
  if (!partner) return res.status(404).json({ error: 'not_found' });

  const events = db.get('commission_events').filter({ partnerId: partner.id }).value();

  const rows = events.map(ev => {
    const invoice = db.get('invoices').find({ id: ev.invoiceId }).value();
    if (!invoice) return null;
    const client = db.get('clients').find({ id: invoice.client_id }).value();

    const commission = Math.round((invoice.amount * partner.commissionRate) / 100 * 100) / 100;

    // Real, honest state machine — never inferred, always derived from the
    // actual invoice status plus whether an admin has recorded a real payout.
    let status;
    if (invoice.status !== 'paid') status = 'pending'; // client hasn't paid yet
    else if (ev.payoutStatus === 'paid_out') status = 'paid_out'; // partner has been paid
    else status = 'due'; // client paid, partner payout still owed

    return {
      id: ev.id,
      client: client ? client.name : 'Client',
      invoiceCode: invoice.code,
      invoiceAmount: invoice.amount,
      currency: invoice.currency,
      rate: partner.commissionRate,
      commission,
      description: ev.description,
      status,
    };
  }).filter(Boolean);

  const totals = rows.reduce((acc, r) => {
    if (r.status === 'pending') acc.pending += r.commission;
    if (r.status === 'due') acc.due += r.commission;
    if (r.status === 'paid_out') acc.paidOut += r.commission;
    return acc;
  }, { pending: 0, due: 0, paidOut: 0 });

  res.json({
    partner: { name: partner.name, role: partner.role, department: partner.department, commissionRate: partner.commissionRate },
    totals,
    rows,
  });
});

module.exports = router;
