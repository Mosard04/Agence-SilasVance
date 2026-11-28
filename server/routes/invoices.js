const express = require('express');
const PDFDocument = require('pdfkit');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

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
