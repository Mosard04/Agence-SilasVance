const Anthropic = require('@anthropic-ai/sdk');

if (!process.env.ANTHROPIC_API_KEY) {
  console.warn('  ⚠️  ANTHROPIC_API_KEY n\'est pas défini — l\'agent Neuro-Closer répondra avec une erreur tant que la clé n\'est pas dans server/.env.');
}

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Sonnet 5 : bon rapport qualité/coût pour une conversation de qualification commerciale.
// Thinking désactivé et effort modéré — on privilégie la réactivité du chat à la profondeur de raisonnement.
const MODEL = 'claude-sonnet-5';

// Bascule de secours si Sonnet 5 est indisponible (surchargé, limite de débit atteinte,
// panne ou coupure réseau côté Anthropic) : plutôt que de faire planter la conversation,
// on retente une seule fois avec un modèle moins cher. Le SDK retente déjà automatiquement
// la MÊME requête sur le MÊME modèle (max_retries) — ça ne suffit pas en cas de panne
// prolongée ou de surcharge soutenue, d'où cette bascule vers un modèle différent.
const FALLBACK_MODEL = 'claude-haiku-4-5';

// On ne bascule QUE sur des pannes d'infrastructure (débit, serveur, réseau) — jamais sur
// une erreur de requête (400/401/403/404) : la même erreur se reproduirait à l'identique
// sur n'importe quel modèle, donc retenter ne change rien. On ne bascule pas non plus sur
// un "refusal" (stop_reason) : ce n'est pas une exception, c'est une réponse 200 — une
// décision de politique de contenu qui se reproduirait pareil sur Haiku.
function isFallbackWorthy(error) {
  return (
    error instanceof Anthropic.RateLimitError ||
    error instanceof Anthropic.InternalServerError ||
    error instanceof Anthropic.APIConnectionError
  );
}

// Enveloppe client.messages.create() avec la bascule Sonnet 5 -> Haiku 4.5 ci-dessus.
async function createMessage(params) {
  try {
    return await client.messages.create(params);
  } catch (error) {
    if (params.model !== MODEL || !isFallbackWorthy(error)) throw error;
    console.warn(`  ⚠️  ${MODEL} indisponible (${error.message}) — bascule sur ${FALLBACK_MODEL}.`);
    return client.messages.create({ ...params, model: FALLBACK_MODEL });
  }
}

module.exports = { client, MODEL, FALLBACK_MODEL, createMessage };
