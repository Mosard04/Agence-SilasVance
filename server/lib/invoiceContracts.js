// Calcul de la répartition acompte/solde (cahier des charges, section 5 : acompte
// de 40 à 50% systématique à la signature). Logique pure, sans DB, pour rester
// testable isolément — voir routes/admin.js (POST /invoices) pour l'utilisation
// réelle avec génération de code et écriture en base.
const MIN_DEPOSIT_PCT = 40;
const MAX_DEPOSIT_PCT = 50;

// Le solde = total - acompte (jamais recalculé indépendamment avec son propre
// arrondi) : garantit que les deux lignes somment EXACTEMENT au total du contrat,
// centime près — une "transparence" qui ne tomberait pas juste serait pire que
// pas de transparence du tout.
function computeDepositSplit(totalAmount, depositPct) {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw Object.assign(new Error('invalid_total_amount'), { code: 'invalid_total_amount' });
  }
  if (!Number.isInteger(depositPct) || depositPct < MIN_DEPOSIT_PCT || depositPct > MAX_DEPOSIT_PCT) {
    throw Object.assign(new Error('invalid_deposit_pct'), { code: 'invalid_deposit_pct' });
  }
  const depositAmount = Math.round(totalAmount * depositPct) / 100;
  const balanceAmount = Math.round((totalAmount - depositAmount) * 100) / 100;
  return { depositAmount, balanceAmount };
}

// Génère le prochain code "INV-ANNÉE-NNN" en cherchant le plus grand numéro déjà
// utilisé CETTE année (pas un simple count() — un code supprimé ne doit jamais
// être réutilisé par une facture différente). db injecté (pas require('../db')
// ici) pour garder ce fichier testable sans connexion réelle — voir
// routes/admin.js (contrats ponctuels) et lib/subscriptionScheduler.js
// (abonnements récurrents), les deux seuls appelants.
async function nextInvoiceCode(db) {
  const year = new Date().getFullYear();
  const { rows } = await db.query(
    `SELECT code FROM invoices WHERE code LIKE $1 ORDER BY code DESC LIMIT 1`,
    [`INV-${year}-%`]
  );
  const last = rows[0] ? Number(rows[0].code.split('-')[2]) : 0;
  return `INV-${year}-${String(last + 1).padStart(3, '0')}`;
}

module.exports = { computeDepositSplit, MIN_DEPOSIT_PCT, MAX_DEPOSIT_PCT, nextInvoiceCode };
