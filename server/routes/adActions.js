// Lien cliqué depuis Discord pour approuver/rejeter une action réelle sur le compte
// publicitaire d'un client (pause, reprise, changement de budget) — voir la création
// de la demande dans routes/admin.js (POST /ad-action-requests) et lib/discordHitl.js
// pour le message envoyé. Public et gardé par un token à usage unique, PAS par une
// session admin : c'est un simple clic depuis un message Discord, pas une page de
// l'Espace Admin.
const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const sec = require('../middleware/security');
const secretsStore = require('../lib/secretsStore');
const metaAds = require('../lib/metaAds');
const discordHitl = require('../lib/discordHitl');

const router = express.Router();
router.use(sec.noStore);

function htmlPage(title, body) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title} — Zile Group</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#13111c;color:#f2f0ea;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;box-sizing:border-box;}
.box{max-width:480px;text-align:center;} h1{font-size:22px;margin-bottom:12px;} p{color:#b8b4c4;line-height:1.5;}</style>
</head><body><div class="box"><h1>${title}</h1><p>${body}</p></div></body></html>`;
}

router.get('/decide/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  const token = String(req.query.token || '');
  const decision = String(req.query.decision || '');
  if (!Number.isInteger(id) || id <= 0 || !token || !['approve', 'reject'].includes(decision)) {
    return res.status(400).send(htmlPage('Lien invalide', "Ce lien est incomplet ou mal formé."));
  }

  const { rows } = await db.query('SELECT * FROM ad_action_requests WHERE id = $1', [id]);
  const actionReq = rows[0];
  if (!actionReq) return res.status(404).send(htmlPage('Introuvable', "Cette demande n'existe pas ou a déjà été supprimée."));
  if (actionReq.status !== 'pending') {
    const already = { rejected: 'rejetée', executed: 'exécutée', failed: 'tentée (et a échoué)' }[actionReq.status] || actionReq.status;
    return res.status(409).send(htmlPage('Déjà traité', `Cette demande a déjà été ${already} — aucune action supplémentaire n'a été prise.`));
  }
  if (actionReq.decision_token !== token || new Date(actionReq.decision_token_expires_at) < new Date()) {
    return res.status(403).send(htmlPage('Lien expiré ou invalide', "Ce lien n'est plus valide — redemande l'action depuis l'Espace Admin."));
  }

  if (decision === 'reject') {
    await db.query("UPDATE ad_action_requests SET status = 'rejected', decided_at = now() WHERE id = $1", [id]);
    sec.log('ad_action_rejected', req, { id });
    return res.send(htmlPage('Rejeté', "Cette action a été rejetée — rien n'a été modifié sur le compte publicitaire du client."));
  }

  // Approbation : exécute réellement l'action sur le compte Meta du client.
  const account = (await db.query('SELECT * FROM client_ad_accounts WHERE id = $1', [actionReq.client_ad_account_id])).rows[0];
  const metaToken = account && await secretsStore.get(`meta_ads_token:${account.id}`);
  if (!account || !metaToken) {
    await db.query(
      "UPDATE ad_action_requests SET status = 'failed', error_message = 'compte ou token introuvable', decided_at = now() WHERE id = $1",
      [id]
    );
    return res.status(409).send(htmlPage('Échec', "Le compte publicitaire ou son token est introuvable — rien n'a été exécuté."));
  }

  try {
    if (actionReq.action_type === 'pause') await metaAds.setEntityStatus(actionReq.entity_id, metaToken, 'PAUSED');
    else if (actionReq.action_type === 'resume') await metaAds.setEntityStatus(actionReq.entity_id, metaToken, 'ACTIVE');
    else if (actionReq.action_type === 'set_daily_budget') await metaAds.setAdSetDailyBudget(actionReq.entity_id, metaToken, actionReq.payload.dailyBudgetCents);

    await db.query("UPDATE ad_action_requests SET status = 'executed', decided_at = now() WHERE id = $1", [id]);
    sec.log('ad_action_executed', req, { id, actionType: actionReq.action_type, entityId: actionReq.entity_id });
    await discordHitl.sendDecisionConfirmation(
      process.env.DISCORD_AD_ACTIONS_WEBHOOK,
      `✅ Action exécutée : **${actionReq.action_type}** sur "${actionReq.entity_name || actionReq.entity_id}".`
    );
    res.send(htmlPage('Exécuté', `L'action a été appliquée sur le compte publicitaire : ${actionReq.entity_name || actionReq.entity_id}.`));
  } catch (err) {
    await db.query("UPDATE ad_action_requests SET status = 'failed', error_message = $2, decided_at = now() WHERE id = $1", [id, err.message]);
    sec.log('ad_action_failed', req, { id, message: err.message });
    res.status(502).send(htmlPage('Échec côté Meta', `L'API Meta a refusé l'action : ${err.message}`));
  }
}));

module.exports = router;
