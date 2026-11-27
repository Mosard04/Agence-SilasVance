// Balayage quotidien du risque de désabonnement : prend un instantané du score de
// chaque client actif, détecte les FRANCHISSEMENTS de seuil (pas juste "est
// actuellement à risque", sinon relance tous les jours — voir computeTrend dans
// lib/churnRisk.js), et déclenche un brouillon de message via l'agent Mastra.
//
// Reste volontairement CommonJS/DB pur — ne touche jamais directement aux
// packages ESM-only (@mastra/*) : la fonction de rédaction est INJECTÉE en
// paramètre par server.js (qui, lui, a déjà résolu l'import() dynamique de
// server/mastra/). Ça permet aussi de tester ce module sans Mastra du tout.
const db = require('../db');
const churnRisk = require('./churnRisk');
const sec = require('../middleware/security');

// Évite de re-proposer une relance tous les jours tant que le client reste
// au-dessus du seuil — une fois tous les 14 jours maximum par client.
const OUTREACH_COOLDOWN_DAYS = 14;

async function computeClientRisk(clientId) {
  const [invoices, projects, calendarItems, chatbotStatsRows] = await Promise.all([
    db.query('SELECT status, due_date FROM invoices WHERE client_id = $1', [clientId]),
    db.query('SELECT progress FROM projects WHERE client_id = $1', [clientId]),
    db.query('SELECT date FROM calendar_items WHERE client_id = $1', [clientId]),
    db.query('SELECT satisfaction FROM chatbot_stats WHERE client_id = $1', [clientId]),
  ]);
  return churnRisk.computeChurnRisk({
    invoices: invoices.rows,
    projects: projects.rows,
    calendarItems: calendarItems.rows,
    chatbotStats: chatbotStatsRows.rows[0] || { satisfaction: '—' },
  });
}

// draftOutreachMessage({clientName, score, factors}) -> Promise<string> (injecté,
// voir server/mastra/churnOutreach.mjs). notifyDraft({...}) -> Promise<void>,
// optionnel (alerte Discord). Les deux sont optionnels pour permettre de tester
// uniquement le calcul + l'historique, sans dépendance externe.
async function runChurnRiskSweep({ draftOutreachMessage, notifyDraft } = {}) {
  const clients = (await db.query("SELECT id, name FROM clients WHERE status = 'active'")).rows;
  const results = [];

  for (const client of clients) {
    const { score, level, factors } = await computeClientRisk(client.id);

    // Instantané du jour — idempotent (UNIQUE client_id+snapshot_date) : rejouer
    // le balayage le même jour écrase avec le score le plus récent, ne duplique rien.
    await db.query(
      `INSERT INTO client_risk_history (client_id, score, level, factors) VALUES ($1,$2,$3,$4)
       ON CONFLICT (client_id, snapshot_date) DO UPDATE SET score = EXCLUDED.score, level = EXCLUDED.level, factors = EXCLUDED.factors`,
      [client.id, score, level, JSON.stringify(factors)]
    );

    const history = (await db.query(
      'SELECT score, snapshot_date FROM client_risk_history WHERE client_id = $1 ORDER BY snapshot_date DESC LIMIT 30',
      [client.id]
    )).rows;
    const trend = churnRisk.computeTrend(history);

    results.push({ clientId: client.id, name: client.name, score, level, factors, trend });

    if (trend && trend.crossedThreshold && draftOutreachMessage) {
      const cooldownCutoff = new Date(Date.now() - OUTREACH_COOLDOWN_DAYS * 86400000);
      const recentOutreach = (await db.query(
        'SELECT id FROM client_outreach_log WHERE client_id = $1 AND created_at > $2',
        [client.id, cooldownCutoff]
      )).rows[0];
      if (!recentOutreach) {
        try {
          const draft = await draftOutreachMessage({ clientName: client.name, score, factors });
          const { rows } = await db.query(
            'INSERT INTO client_outreach_log (client_id, trigger_score, draft_message) VALUES ($1,$2,$3) RETURNING id',
            [client.id, score, draft]
          );
          sec.log('churn_outreach_drafted', null, { clientId: client.id, score, outreachId: rows[0].id });
          if (notifyDraft) await notifyDraft({ clientId: client.id, clientName: client.name, score, draft, outreachId: rows[0].id });
        } catch (err) {
          console.error('Échec de la rédaction de relance pour le client', client.id, ':', err.message);
        }
      }
    }
  }

  return results;
}

module.exports = { runChurnRiskSweep, computeClientRisk, OUTREACH_COOLDOWN_DAYS };
