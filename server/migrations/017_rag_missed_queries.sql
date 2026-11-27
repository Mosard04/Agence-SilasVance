-- Journal des requêtes RAG manquées : quand le Neuro-Closer cherche dans la base de
-- connaissances (lib/ragIngest.js) et ne trouve rien d'assez pertinent, la question
-- du visiteur est journalisée ici plutôt que silencieusement ignorée — ça dit à
-- l'admin précisément quelles questions restent sans réponse documentaire, donc quoi
-- uploader en priorité (onglet admin "Base de connaissances").
CREATE TABLE rag_missed_queries (
  id          SERIAL PRIMARY KEY,
  session_id  INTEGER REFERENCES neuro_closer_sessions(id) ON DELETE SET NULL,
  query       TEXT NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('no_documents', 'low_confidence')),
  best_score  NUMERIC(5,4),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rag_missed_queries_created_at ON rag_missed_queries(created_at);
