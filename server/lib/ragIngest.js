const db = require('../db');
const embeddings = require('./embeddings');

const CHUNK_SIZE = 1000;   // caractères par morceau — large aproximation mais simple et robuste
const CHUNK_OVERLAP = 150; // chevauchement pour ne pas couper une idée en deux au mauvais endroit

function chunkText(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(start + CHUNK_SIZE, clean.length);
    chunks.push(clean.slice(start, end));
    if (end === clean.length) break;
    start = end - CHUNK_OVERLAP;
  }
  return chunks.filter(c => c.trim().length > 0);
}

// Découpe le texte, calcule les embeddings (par lots de 32 pour rester sous les
// limites de l'API Voyage), et insère document + morceaux dans une transaction.
async function ingestDocument({ title, filename, uploadedBy, text }) {
  if (!embeddings.isConfigured()) {
    const err = new Error('rag_not_configured');
    err.code = 'rag_not_configured';
    throw err;
  }
  const chunks = chunkText(text);
  if (chunks.length === 0) {
    const err = new Error('empty_document');
    err.code = 'empty_document';
    throw err;
  }

  const allEmbeddings = [];
  const BATCH = 32;
  for (let i = 0; i < chunks.length; i += BATCH) {
    const batch = chunks.slice(i, i + BATCH);
    const vectors = await embeddings.embed(batch, 'document');
    allEmbeddings.push(...vectors);
  }

  return db.run(async client => {
    const { rows } = await client.query(
      'INSERT INTO rag_documents (title, filename, uploaded_by) VALUES ($1,$2,$3) RETURNING id',
      [title, filename, uploadedBy || null]
    );
    const documentId = rows[0].id;
    for (let i = 0; i < chunks.length; i++) {
      await client.query(
        'INSERT INTO rag_chunks (document_id, chunk_index, content, embedding) VALUES ($1,$2,$3,$4)',
        [documentId, i, chunks[i], JSON.stringify(allEmbeddings[i])]
      );
    }
    return { documentId, chunkCount: chunks.length };
  });
}

// Recherche les K morceaux les plus pertinents pour une question donnée, tous
// documents confondus. À l'échelle d'une bibliothèque d'une agence (quelques
// dizaines à centaines de morceaux), comparer en mémoire est largement assez
// rapide — pas besoin d'index vectoriel natif pour ce volume.
async function search(query, topK = 3) {
  if (!embeddings.isConfigured()) return [];
  const { rows } = await db.query('SELECT id, document_id, content, embedding FROM rag_chunks');
  if (rows.length === 0) return [];
  const [queryVector] = await embeddings.embed([query], 'query');
  const scored = rows.map(r => ({
    content: r.content,
    documentId: r.document_id,
    score: embeddings.cosineSimilarity(queryVector, r.embedding),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

module.exports = { chunkText, ingestDocument, search };
