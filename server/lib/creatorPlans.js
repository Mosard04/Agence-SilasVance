// Activation d'un palier créateur (voir migrations/035_hub_real_payments.sql) —
// utilisé à la fois par la confirmation manuelle admin (routes/hubAdmin.js) et
// par le paiement réel automatique (routes/hub.js) : une seule logique, jamais
// deux implémentations qui pourraient diverger.
const db = require('../db');

async function activatePlan(creatorId, plan, providerRef) {
  await db.query('UPDATE creators SET plan = $2 WHERE id = $1', [creatorId, plan]);
  await db.query(
    "UPDATE subscriptions SET status = 'active', provider_ref = $3 WHERE creator_id = $1 AND status = 'pending_payment' AND plan = $2",
    [creatorId, plan, providerRef || null]
  );
}

module.exports = { activatePlan };
