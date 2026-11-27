-- RAG documentaire : permet d'uploader des PDF (tarifs, catalogue, procédures)
-- pour que l'Agent Neuro-Closer réponde depuis de vrais documents plutôt que
-- d'improviser.
--
-- Note honnête sur "pgvector" : l'extension n'est pas installable sur cette
-- machine de développement (pas d'accès root/sudo pour l'ajouter au paquet
-- Postgres). L'embedding (vecteur numérique) est donc stocké en JSONB et la
-- similarité cosinus est calculée côté Node (voir server/lib/embeddings.js) —
-- même capacité finale (recherche sémantique réelle via Voyage AI), juste sans
-- l'opérateur natif "<=>" de Postgres. Si pgvector devient disponible plus tard
-- (VPS avec accès root, Supabase, Neon...), migrer est direct : remplacer la
-- colonne JSONB par VECTOR(1024) et réinsérer les embeddings déjà calculés.
CREATE TABLE rag_documents (
  id         SERIAL PRIMARY KEY,
  title      TEXT NOT NULL,
  filename   TEXT NOT NULL,
  uploaded_by INTEGER, -- admins.id
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rag_chunks (
  id          SERIAL PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES rag_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content     TEXT NOT NULL,
  embedding   JSONB NOT NULL, -- tableau de nombres (float), voir lib/embeddings.js
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rag_chunks_document_id ON rag_chunks(document_id);
