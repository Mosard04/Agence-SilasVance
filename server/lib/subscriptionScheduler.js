// Balayage quotidien de la facturation récurrente (cahier des charges, section 1
// "Modèle économique" : abonnements récurrents CRM/automatisation/gestion
// digitale — voir migrations/027_recurring_subscriptions.sql). Contrairement aux
// autres balayages de ce projet (churnScheduler, b2bProspectingScheduler), AUCUN
// agent IA ici — une facture d'abonnement est purement mécanique, générée selon
// des termes que l'admin a lui-même fixés à la création, rien à faire valider.
//
// L'avance du prochain cycle se fait depuis l'ANCIENNE next_billing_date (pas
// depuis la date du jour) : si le balayage tourne en retard un jour (serveur
// redémarré, panne...), le cycle suivant ne dérive pas — il reste calé sur le
// calendrier d'origine de l'abonnement.
const db = require('../db');
const { nextInvoiceCode } = require('./invoiceContracts');

const CYCLE_DAYS = { mensuel: 30, trimestriel: 90, annuel: 365 };

// notifyInvoice({...}) -> Promise<void>, optionnel (alerte Discord) — voir server.js.
async function runSubscriptionBillingSweep({ notifyInvoice } = {}) {
  const due = (await db.query(
    `SELECT s.*, c.name AS client_name FROM client_subscriptions s
     JOIN clients c ON c.id = s.client_id
     WHERE s.status = 'active' AND s.next_billing_date <= CURRENT_DATE`
  )).rows;

  const results = [];
  for (const sub of due) {
    const code = await nextInvoiceCode(db);
    const today = new Date().toISOString().slice(0, 10);
    const { rows } = await db.query(
      `INSERT INTO invoices (client_id, code, amount, currency, status, due_date, kind, subscription_id)
       VALUES ($1,$2,$3,$4,'pending',$5,'subscription',$6) RETURNING id`,
      [sub.client_id, code, sub.amount_usd, sub.currency, today, sub.id]
    );
    const invoiceId = rows[0].id;
    const cycleDays = CYCLE_DAYS[sub.billing_cycle] || 30;
    await db.query(
      `UPDATE client_subscriptions SET next_billing_date = next_billing_date + ($2 * INTERVAL '1 day'), last_invoice_id = $3 WHERE id = $1`,
      [sub.id, cycleDays, invoiceId]
    );

    results.push({ subscriptionId: sub.id, client: sub.client_name, label: sub.label, invoiceId, code, amount: Number(sub.amount_usd) });
    if (notifyInvoice) {
      await notifyInvoice({ clientName: sub.client_name, label: sub.label, amount: Number(sub.amount_usd), code, invoiceId });
    }
  }
  return results;
}

module.exports = { runSubscriptionBillingSweep, CYCLE_DAYS };
