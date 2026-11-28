// Balayage quotidien de la prospection B2B : pour chaque prospect encore "en jeu"
// (pas répondu, pas de rendez-vous, pas gagné/perdu), déclenche soit le premier
// cold-email (aucun brouillon encore envoyé) soit une relance espacée dans le temps
// (voir FOLLOWUP_DELAY_DAYS) — jamais plus de MAX_SEQUENCE_STEPS tentatives pour ne
// pas harceler un prospect qui ne répond pas. Même structure que lib/churnScheduler.js :
// CommonJS/DB pur, la fonction de rédaction (ESM, Mastra) est INJECTÉE par server.js.
//
// Discipline financière (cahier des charges, section 5) : le coupe-circuit
// budgétaire est vérifié par l'appelant (voir mastra/b2bProspecting.mjs n'est PAS
// appelé directement ici — c'est server.js qui enchaîne budgetGuard.checkBudget
// AVANT d'invoquer draftColdEmail, exactement comme pour le Neuro-Closer natif).
const db = require('../db');

const FOLLOWUP_DELAY_DAYS = 4;
const MAX_SEQUENCE_STEPS = 3;
const ACTIVE_STATUSES = ['new', 'contacted'];

// draftColdEmail({companyName, contactName, sector, country, sequenceStep}) ->
// Promise<{subject, body, usage}> (injecté, voir mastra/b2bProspecting.mjs).
// notifyDraft({...}) -> Promise<void>, optionnel (alerte Discord).
async function runB2bProspectingSweep({ draftColdEmail, notifyDraft } = {}) {
  const prospects = (await db.query(
    `SELECT id, agency_id, company_name, contact_name, email, sector, country, status
     FROM b2b_prospects WHERE status = ANY($1)`,
    [ACTIVE_STATUSES]
  )).rows;

  const results = [];

  for (const prospect of prospects) {
    const latest = (await db.query(
      `SELECT sequence_step, status, created_at FROM b2b_outreach_log
       WHERE prospect_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [prospect.id]
    )).rows[0];

    let nextStep = null;
    if (!latest) {
      nextStep = 1; // jamais contacté
    } else if (latest.sequence_step < MAX_SEQUENCE_STEPS) {
      const daysSince = (Date.now() - new Date(latest.created_at).getTime()) / 86400000;
      if (daysSince >= FOLLOWUP_DELAY_DAYS) nextStep = latest.sequence_step + 1;
    }

    results.push({ prospectId: prospect.id, company: prospect.company_name, nextStep, skipped: nextStep === null });
    if (nextStep === null || !draftColdEmail) continue;

    try {
      const draft = await draftColdEmail({
        companyName: prospect.company_name, contactName: prospect.contact_name,
        sector: prospect.sector, country: prospect.country, sequenceStep: nextStep,
      });
      const { rows } = await db.query(
        `INSERT INTO b2b_outreach_log (prospect_id, sequence_step, subject, draft_body)
         VALUES ($1,$2,$3,$4) RETURNING id`,
        [prospect.id, nextStep, draft.subject, draft.body]
      );
      if (notifyDraft) {
        await notifyDraft({
          prospectId: prospect.id, company: prospect.company_name, sequenceStep: nextStep,
          subject: draft.subject, outreachId: rows[0].id,
        });
      }
    } catch (err) {
      console.error('Échec de la rédaction du cold-email pour le prospect', prospect.id, ':', err.message);
    }
  }

  return results;
}

module.exports = { runB2bProspectingSweep, FOLLOWUP_DELAY_DAYS, MAX_SEQUENCE_STEPS, ACTIVE_STATUSES };
