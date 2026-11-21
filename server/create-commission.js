// server/create-commission.js
// Usage : node create-commission.js
// Lie une commission à une facture existante pour un partenaire donné.
// Modifie les valeurs ci-dessous puis lance le script.
require('dotenv').config();
const db = require('./db');

// ---- Modifie ces valeurs avant de lancer le script ----
const PARTNER_EMAIL = 'nouveau.partenaire@exemple.com'; // le partenaire qui touche la commission
const INVOICE_CODE = 'INV-2026-014';                     // le code exact de la facture concernée
const DESCRIPTION = 'Signature client — Nom du client';  // note libre, visible dans son tableau de bord
// --------------------------------------------------------

async function main() {
  const partner = (await db.query('SELECT * FROM partners WHERE email = $1', [PARTNER_EMAIL.toLowerCase().trim()])).rows[0];
  if (!partner) {
    console.log('❌ Aucun partenaire trouvé avec cet email. Crée-le d\'abord avec create-partner.js');
    process.exit(1);
  }

  const invoice = (await db.query('SELECT * FROM invoices WHERE code = $1', [INVOICE_CODE])).rows[0];
  if (!invoice) {
    console.log('❌ Aucune facture trouvée avec ce code.');
    process.exit(1);
  }

  const { rows } = await db.query(
    "INSERT INTO commission_events (partner_id, invoice_id, description, payout_status) VALUES ($1,$2,$3,'not_paid') RETURNING id",
    [partner.id, invoice.id, DESCRIPTION]
  );

  console.log('✅ Commission liée — id =', rows[0].id);
  console.log(`   ${partner.name} touchera ${partner.commission_rate}% de ${invoice.amount} ${invoice.currency} (facture ${invoice.code}).`);
  console.log('   Statut affiché automatiquement selon si la facture est payée ou non.');
  await db.pool.end();
}

main();
