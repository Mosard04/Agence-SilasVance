// Coupe-circuit budgétaire : avant CHAQUE appel à Claude, vérifie que le total
// dépensé ce mois-ci pour ce périmètre n'a pas déjà atteint la limite configurée —
// si oui, l'appel est REFUSÉ avant de coûter quoi que ce soit. Un vrai coupe-circuit
// coupe AVANT la dépense, pas une alerte qui arrive après coup.
//
// Portée générique (scope_type 'agency' ou 'client') dès le départ, mais SEULE la
// portée 'agency' (scope_id 'default') est branchée aujourd'hui dans les routes —
// les deux agents en service (Neuro-Closer, Gatekeeper) servent l'agence elle-même,
// pas un client spécifique. La portée 'client' est prête à l'emploi dès qu'un agent
// IA facturé par client existera (ex: secrétaire WhatsApp), pas avant.

// $/1M tokens — à vérifier périodiquement sur anthropic.com/pricing, les tarifs changent.
const PRICING = {
  'claude-sonnet-5': { input: 3.00, output: 15.00 },
  'claude-haiku-4-5': { input: 1.00, output: 5.00 },
};
// Modèle inconnu (nouveau modèle pas encore ajouté ci-dessus) : repli au tarif le
// plus CHER connu — mieux vaut surestimer un coût et couper un peu tôt que sous-
// estimer et laisser le coupe-circuit passer à côté d'un vrai dépassement.
const FALLBACK_PRICING = { input: 3.00, output: 15.00 };

function computeCostUsd(model, inputTokens, outputTokens) {
  const p = PRICING[model] || FALLBACK_PRICING;
  return (Number(inputTokens) || 0) / 1e6 * p.input + (Number(outputTokens) || 0) / 1e6 * p.output;
}

async function getMonthlySpend(db, scopeType, scopeId) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(cost_usd), 0) AS total FROM ai_spend_log
     WHERE scope_type = $1 AND scope_id = $2 AND created_at >= date_trunc('month', now())`,
    [scopeType, scopeId]
  );
  return Number(rows[0].total);
}

async function getBudget(db, scopeType, scopeId) {
  const { rows } = await db.query(
    'SELECT monthly_limit_usd FROM ai_budgets WHERE scope_type = $1 AND scope_id = $2',
    [scopeType, scopeId]
  );
  return rows[0] ? Number(rows[0].monthly_limit_usd) : null; // null = aucune limite configurée -> pas de coupe-circuit
}

// À appeler AVANT un appel Claude.
async function checkBudget(db, scopeType, scopeId) {
  const limit = await getBudget(db, scopeType, scopeId);
  if (limit === null) return { allowed: true, spent: 0, limit: null };
  const spent = await getMonthlySpend(db, scopeType, scopeId);
  return { allowed: spent < limit, spent, limit };
}

// À appeler APRÈS un appel Claude réussi, avec response.model et response.usage.
async function recordSpend(db, { scopeType, scopeId, agent, model, inputTokens, outputTokens }) {
  const cost = computeCostUsd(model, inputTokens, outputTokens);
  await db.query(
    `INSERT INTO ai_spend_log (scope_type, scope_id, agent, model, input_tokens, output_tokens, cost_usd)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [scopeType, scopeId, agent, model, inputTokens || 0, outputTokens || 0, cost]
  );
  return cost;
}

module.exports = { checkBudget, recordSpend, getMonthlySpend, getBudget, computeCostUsd, PRICING };
