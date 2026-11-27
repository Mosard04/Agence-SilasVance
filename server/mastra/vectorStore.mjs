// Stockage Mastra (mémoire + vecteurs) — MÊME base PostgreSQL que le reste du
// serveur (server/db.js) : aucune nouvelle base, aucun nouveau serveur séparé.
//
// Nuance constatée en inspectant le paquet installé (pas supposée à l'avance) :
// PostgresStore accepte un pg.Pool pré-construit (voir buildStorage ci-dessous,
// réutilise dbModule.pool) — mais la classe PgVector de cette version de
// @mastra/pg N'ACCEPTE PAS cette option (son constructeur ne reconnaît que
// connectionString / host+port+... / CloudSQL, jamais { pool }). PgVector gère
// donc SON PROPRE pool interne via connectionString — même base de données,
// même serveur Postgres, juste un deuxième pool de connexions dans ce process.
//
// Package ESM-only chargé par import() dynamique depuis server.js (CommonJS, zéro
// build step) — interop Node.js standard, pas un contournement.
//
// Embeddings : @mastra/fastembed a été écarté — son postinstall (onnxruntime-node)
// télécharge un binaire natif depuis un hôte externe injoignable dans cet
// environnement (réseau sortant restreint, constaté à l'installation, pas une
// préférence). On réutilise donc lib/embeddings.js (Voyage AI), DÉJÀ configuré et
// testé pour le RAG existant du Neuro-Closer — zéro nouvelle clé API, zéro
// dépendance supplémentaire. PgVector ne connaît que des tableaux de nombres : peu
// importe quel SDK les a produits.
import { PostgresStore, PgVector } from '@mastra/pg';
import dbModule from '../db.js';
import embeddingsModule from '../lib/embeddings.js';

export const INDEX_NAME = 'mastra_rag_chunks';

let _storage = null;
let _vectorStore = null;
let _indexDimension = null;
let _initPromise = null;

function getStorage() {
  if (!_storage) {
    _storage = new PostgresStore({ id: 'zile-mastra-storage', pool: dbModule.pool });
  }
  return _storage;
}

function getVectorStore() {
  if (!_vectorStore) {
    _vectorStore = new PgVector({ id: 'zile-mastra-vectors', connectionString: process.env.DATABASE_URL });
  }
  return _vectorStore;
}

// La dimension exacte des vecteurs Voyage n'est pas supposée à l'avance (dépend du
// modèle configuré via VOYAGE_EMBED_MODEL, voir server/.env.example) — on la
// déduit du premier vecteur réellement produit, puis on crée l'index UNE fois
// avec cette dimension observée. Idempotent via un Promise partagé.
async function ensureIndex(sampleVector) {
  if (!_initPromise) {
    _indexDimension = sampleVector.length;
    _initPromise = getVectorStore().createIndex({ indexName: INDEX_NAME, dimension: _indexDimension });
  }
  return _initPromise;
}

// Découpe + embed + stocke un document PDF déjà extrait en texte, avec les
// métadonnées d'isolation OBLIGATOIRES (agencyId, clientId) attachées à CHAQUE
// morceau — c'est cette métadonnée, pas une convention côté agent, qui garantit
// l'étanchéité entre agences (voir tools/ragQueryTool.mjs).
export async function ingestDocument({ agencyId, clientId, documentId, title, text }) {
  if (!embeddingsModule.isConfigured()) {
    const err = new Error('rag_not_configured');
    err.code = 'rag_not_configured';
    throw err;
  }

  const { MDocument } = await import('@mastra/rag');
  const doc = MDocument.fromText(text, { documentId, title });
  const chunks = await doc.chunk({ strategy: 'recursive', maxSize: 512, overlap: 50 });
  if (chunks.length === 0) {
    const err = new Error('empty_document');
    err.code = 'empty_document';
    throw err;
  }

  // Par lots de 32, mêmes limites que lib/ragIngest.js existant (API Voyage).
  const texts = chunks.map(c => c.text);
  const allEmbeddings = [];
  const BATCH = 32;
  for (let i = 0; i < texts.length; i += BATCH) {
    const vectors = await embeddingsModule.embed(texts.slice(i, i + BATCH), 'document');
    allEmbeddings.push(...vectors);
  }

  await ensureIndex(allEmbeddings[0]);

  const metadata = chunks.map((c, i) => ({
    agencyId,
    clientId: clientId ?? null,
    documentId,
    title,
    chunkIndex: i,
    text: c.text,
  }));

  await getVectorStore().upsert({ indexName: INDEX_NAME, vectors: allEmbeddings, metadata });
  return { chunkCount: chunks.length };
}

// Cherche les K morceaux les plus proches, filtrés OBLIGATOIREMENT par agence (et
// client si fourni) — voir tools/ragQueryTool.mjs pour qui a le droit d'appeler
// cette fonction avec quelles valeurs (jamais fournies par le modèle lui-même).
export async function queryDocuments({ agencyId, clientId, queryText, topK = 5 }) {
  if (!agencyId) throw new Error('queryDocuments: agencyId est obligatoire');
  if (!embeddingsModule.isConfigured() || !_initPromise) return []; // rien n'a encore été indexé (ou RAG désactivé)
  await _initPromise;

  const [queryVector] = await embeddingsModule.embed([queryText], 'query');

  // Un client voit SES documents + les documents partagés à toute l'agence
  // (clientId NULL côté stockage) ; sans clientId, seuls les documents partagés
  // à l'agence sont visibles (pas de fuite entre les clients d'une même agence).
  const filter = clientId
    ? { agencyId, $or: [{ clientId }, { clientId: null }] }
    : { agencyId, clientId: null };

  return getVectorStore().query({ indexName: INDEX_NAME, queryVector, topK, filter });
}

export { getStorage, getVectorStore };
