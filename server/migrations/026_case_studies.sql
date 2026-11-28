-- Bibliothèque d'études de cas (cahier des charges, section 5 "Règles de gestion"
-- : "Réplication méthodologique — documenter chaque campagne réussie dans un
-- secteur moteur en Haïti pour en faire une étude de cas SERVANT À DÉMARCHER
-- d'autres industries localement et à l'étranger").
--
-- "Servant à démarcher" = pas juste un classeur interne : une fois publiée, une
-- étude de cas est injectée dans la MÊME base de connaissances RAG déjà utilisée
-- par l'agent Neuro-Closer public (rag_documents/rag_chunks, voir
-- migrations/008_rag.sql, lib/ragIngest.js) — pas la base Mastra multi-tenant
-- séparée (mastra_rag_documents), réservée aux agences locataires qui louent
-- l'outil, pas aux vrais visiteurs du site. C'est le Neuro-Closer PUBLIC qui
-- démarche, donc c'est SA base de connaissances qui doit les contenir.
--
-- client_id nullable + ON DELETE SET NULL : une étude de cas doit survivre même
-- si le client cité change de statut ou est supprimé (le cas reste valable, la
-- référence au client devient juste anonyme).
CREATE TABLE case_studies (
  id              SERIAL PRIMARY KEY,
  client_id       INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  sector          TEXT NOT NULL,
  title           TEXT NOT NULL,
  challenge       TEXT NOT NULL,
  solution        TEXT NOT NULL,
  results         TEXT NOT NULL,
  published       BOOLEAN NOT NULL DEFAULT false,
  rag_document_id INTEGER REFERENCES rag_documents(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_case_studies_sector ON case_studies(sector);

-- Réutilise la fonction set_updated_at() déjà créée en migration 021.
CREATE TRIGGER trg_case_studies_updated_at BEFORE UPDATE ON case_studies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
