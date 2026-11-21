// server/create-commission.js
// Usage : node create-commission.js
// Lie une commission à une facture existante pour un partenaire donné.
// Modifie les valeurs ci-dessous puis lance le script.

const db = require('./db');

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

// ---- Modifie ces valeurs avant de lancer le script ----
const PARTNER_EMAIL = 'nouveau.partenaire@exemple.com'; // le partenaire qui touche la commission
const INVOICE_CODE = 'INV-2026-014';                     // le code exact de la facture concernée
const DESCRIPTION = 'Signature client — Nom du client';  // note libre, visible dans son tableau de bord
// --------------------------------------------------------

const partner = db.get('partners').find({ email: PARTNER_EMAIL.toLowerCase().trim() }).value();
if (!partner) {
  console.log('❌ Aucun partenaire trouvé avec cet email. Crée-le d\'abord avec create-partner.js');
  process.exit(1);
}

const invoice = db.get('invoices').find({ code: INVOICE_CODE }).value();
if (!invoice) {
  console.log('❌ Aucune facture trouvée avec ce code.');
  process.exit(1);
}

const id = nextId('commission_events');
db.get('commission_events').push({
  id,
  partnerId: partner.id,
  invoiceId: invoice.id,
  description: DESCRIPTION,
  payoutStatus: 'not_paid',
}).write();

console.log('✅ Commission liée — id =', id);
console.log(`   ${partner.name} touchera ${partner.commissionRate}% de ${invoice.amount} ${invoice.currency} (facture ${invoice.code}).`);
console.log('   Statut affiché automatiquement selon si la facture est payée ou non.');
