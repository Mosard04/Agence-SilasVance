-- Intégration Mastra (agents IA + RAG pgvector) — voir server/mastra/.
--
-- PORTÉE DÉLIBÉRÉMENT LIMITÉE : ce projet n'a jamais eu de concept "plusieurs
-- agences locataires" (Zile Group EST l'agence ; "clients" désigne ses propres
-- clients). Construire un vrai pivot multi-tenant toucherait quasiment toutes les
-- tables existantes (leads, projects, invoices, commissions...) — jamais confirmé,
-- donc PAS fait ici. Cette migration ajoute seulement ce qu'il faut pour que
-- l'isolation demandée (Agence A ne voit jamais les documents de l'Agence B) soit
-- réelle et testable pour le sous-système RAG/agent Mastra, sans toucher au reste.
--
-- Une agence "Zile Group" (bootstrap) est créée et assignée à tous les clients
-- existants, pour qu'aucune donnée actuelle ne se retrouve orpheline.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE agencies (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  api_key_hash TEXT NOT NULL, -- sha256 hex de la clé API de l'agence (jamais la clé en clair)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO agencies (name, api_key_hash) VALUES ('Zile Group', 'bootstrap-no-key-set');

ALTER TABLE clients ADD COLUMN agency_id INTEGER REFERENCES agencies(id) ON DELETE CASCADE;
UPDATE clients SET agency_id = (SELECT id FROM agencies WHERE name = 'Zile Group');
ALTER TABLE clients ALTER COLUMN agency_id SET NOT NULL;

-- Documents RAG ingérés via le nouveau pipeline Mastra (distinct de rag_documents/
-- rag_chunks existants, qui restent le système Voyage déjà en place pour le
-- Neuro-Closer — ne pas fusionner les deux sans migration explicite des données).
CREATE TABLE mastra_rag_documents (
  id          SERIAL PRIMARY KEY,
  agency_id   INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE, -- NULL = document partagé à l'échelle de l'agence
  title       TEXT NOT NULL,
  filename    TEXT NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_mastra_rag_documents_agency_client ON mastra_rag_documents(agency_id, client_id);
