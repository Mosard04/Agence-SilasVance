const Anthropic = require('@anthropic-ai/sdk');

if (!process.env.ANTHROPIC_API_KEY) {
  console.warn('  ⚠️  ANTHROPIC_API_KEY n\'est pas défini — l\'agent Neuro-Closer répondra avec une erreur tant que la clé n\'est pas dans server/.env.');
}

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Sonnet 5 : bon rapport qualité/coût pour une conversation de qualification commerciale.
// Thinking désactivé et effort modéré — on privilégie la réactivité du chat à la profondeur de raisonnement.
const MODEL = 'claude-sonnet-5';

module.exports = { client, MODEL };
