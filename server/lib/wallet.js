// Portefeuille interne Zile Group ("KAYIT Wallet", voir migrations/032_wallet_natcash.sql
// pour le contexte complet de cette décision). Règle d'or : le solde n'est JAMAIS
// crédité tant que l'argent réel n'a pas été confirmé par le flux déjà vérifié
// de la passerelle choisie (webhook Stripe signé, capture PayPal, vérification
// MonCash/Natcash) — jamais sur la base d'un simple retour de redirection.
//
// Vision à terme (2026-11-29) : ce portefeuille est pensé comme une monnaie de
// crédit partagée entre plusieurs projets SaaS que l'agence va construire et
// relier entre eux plus tard — pas seulement les factures de l'agence Zile
// Group actuelle. Aujourd'hui le solde est scopé par `client_id` (table
// `clients` de CETTE base). Tant que ces autres projets n'existent pas, il n'y
// a rien de concret à quoi les relier — pas d'architecture multi-projets
// construite par anticipation ici. Le jour où un Projet 2/3 existe réellement,
// il faudra décider : identifiant utilisateur partagé entre projets, ou un
// micro-service "portefeuille" centralisé que chaque projet interroge.
const db = require('../db');

const BONUS_RATE = 0.15; // +15% de pouvoir d'achat offert sur chaque recharge réelle confirmée

async function getWallet(clientId) {
  const { rows } = await db.query('SELECT * FROM client_wallets WHERE client_id = $1', [clientId]);
  if (rows[0]) return rows[0];
  const created = await db.query(
    'INSERT INTO client_wallets (client_id) VALUES ($1) ON CONFLICT (client_id) DO NOTHING RETURNING *', [clientId]
  );
  return created.rows[0] || (await db.query('SELECT * FROM client_wallets WHERE client_id = $1', [clientId])).rows[0];
}

async function getHistory(clientId, limit = 50) {
  const { rows } = await db.query(
    'SELECT * FROM wallet_transactions WHERE client_id = $1 ORDER BY created_at DESC LIMIT $2', [clientId, limit]
  );
  return rows;
}

// Crédite le solde d'une recharge déjà confirmée côté passerelle — idempotent :
// si la recharge est déjà 'completed', ne crédite pas une deuxième fois (un
// webhook peut être renvoyé plusieurs fois par le fournisseur).
async function completeTopup(topupId) {
  return db.run(async (client) => {
    const { rows: topupRows } = await client.query('SELECT * FROM wallet_topups WHERE id = $1 FOR UPDATE', [topupId]);
    const topup = topupRows[0];
    if (!topup) throw new Error('topup_not_found');
    if (topup.status === 'completed') return { alreadyCompleted: true, topup };

    const bonusUsd = Number((Number(topup.amount_usd) * BONUS_RATE).toFixed(2));
    const creditedUsd = Number(topup.amount_usd) + bonusUsd;

    await client.query('UPDATE wallet_topups SET status = $2, bonus_usd = $3, completed_at = now() WHERE id = $1', [topupId, 'completed', bonusUsd]);

    await client.query(
      `INSERT INTO client_wallets (client_id, balance_usd) VALUES ($1, 0)
       ON CONFLICT (client_id) DO NOTHING`, [topup.client_id]
    );
    const { rows: walletRows } = await client.query(
      'UPDATE client_wallets SET balance_usd = balance_usd + $2, updated_at = now() WHERE client_id = $1 RETURNING balance_usd',
      [topup.client_id, creditedUsd]
    );
    const balanceAfter = walletRows[0].balance_usd;

    await client.query(
      `INSERT INTO wallet_transactions (client_id, topup_id, type, amount_usd, balance_after_usd) VALUES ($1,$2,'topup',$3,$4)`,
      [topup.client_id, topupId, creditedUsd, balanceAfter]
    );
    return { alreadyCompleted: false, topup: { ...topup, status: 'completed', bonus_usd: bonusUsd }, bonusUsd, creditedUsd, balanceAfter };
  });
}

async function failTopup(topupId) {
  await db.query("UPDATE wallet_topups SET status = 'failed' WHERE id = $1 AND status = 'pending'", [topupId]);
}

// Paye une facture depuis le solde — refuse si le solde est insuffisant (jamais
// de solde négatif). Débit et passage de la facture à 'paid' dans la même
// transaction : soit les deux réussissent, soit aucun des deux n'est appliqué.
async function spendOnInvoice(clientId, invoice) {
  return db.run(async (client) => {
    await client.query('INSERT INTO client_wallets (client_id) VALUES ($1) ON CONFLICT (client_id) DO NOTHING', [clientId]);
    const balance = Number((await client.query('SELECT balance_usd FROM client_wallets WHERE client_id = $1 FOR UPDATE', [clientId])).rows[0].balance_usd);
    const amount = Number(invoice.amount);
    if (balance < amount) {
      const err = new Error('insufficient_balance');
      err.code = 'insufficient_balance';
      throw err;
    }
    const { rows: updated } = await client.query(
      'UPDATE client_wallets SET balance_usd = balance_usd - $2, updated_at = now() WHERE client_id = $1 RETURNING balance_usd',
      [clientId, amount]
    );
    const balanceAfter = updated[0].balance_usd;
    await client.query(
      `INSERT INTO wallet_transactions (client_id, invoice_id, type, amount_usd, balance_after_usd) VALUES ($1,$2,'spend',$3,$4)`,
      [clientId, invoice.id, -amount, balanceAfter]
    );
    await client.query("UPDATE invoices SET status = 'paid', paid_at = now(), payment_provider = 'wallet' WHERE id = $1", [invoice.id]);
    await client.query(`INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'wallet','paid_from_wallet',$2)`, [invoice.id, JSON.stringify({ amount })]);
    return { balanceAfter };
  });
}

module.exports = { BONUS_RATE, getWallet, getHistory, completeTopup, failTopup, spendOnInvoice };
