// Embeddings via Voyage AI — partenaire recommandé par Anthropic pour l'embedding
// aux côtés de Claude (Claude lui-même n'a pas d'API d'embeddings). Dégradation
// gracieuse si VOYAGE_API_KEY n'est pas configurée : le RAG répond simplement
// "non configuré", exactement comme le Neuro-Closer sans ANTHROPIC_API_KEY.
const MODEL = process.env.VOYAGE_EMBED_MODEL || 'voyage-4-lite';
const ENDPOINT = 'https://api.voyageai.com/v1/embeddings';

function isConfigured() {
  return !!process.env.VOYAGE_API_KEY;
}

// inputType : 'document' pour les morceaux stockés, 'query' pour la question du
// visiteur — Voyage recommande de distinguer les deux pour une meilleure précision.
async function embed(texts, inputType) {
  if (!isConfigured()) throw new Error('VOYAGE_API_KEY non configurée');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.VOYAGE_API_KEY}` },
    body: JSON.stringify({ input: texts, model: MODEL, input_type: inputType }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Voyage API ${res.status} : ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  return data.data.sort((a, b) => a.index - b.index).map(d => d.embedding);
}

function cosineSimilarity(a, b) {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB) || 1);
}

module.exports = { embed, cosineSimilarity, isConfigured, MODEL };
