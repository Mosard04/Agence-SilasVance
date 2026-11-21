-- Agent Neuro-Closer — conversation de qualification sectorielle adaptative.
-- A appliquer apres 001_init.sql : psql "$DATABASE_URL" -f migrations/002_neuro_closer.sql

CREATE TABLE neuro_closer_sessions (
  id              SERIAL PRIMARY KEY,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'qualified', 'abandoned')),
  sector          TEXT,                    -- secteur detecte par l'agent (e-commerce, immobilier, sante, etc.)
  pole            TEXT CHECK (pole IN ('marketing', 'automation', 'dev', NULL)),
  pain_point      TEXT,                    -- douleur principale identifiee pendant le diagnostic
  urgency         TEXT,                    -- niveau d'urgence perçu (faible|moyen|eleve)
  contact_name    TEXT,
  contact_email   TEXT,
  contact_company TEXT,
  message_count   INTEGER NOT NULL DEFAULT 0,
  ip_hash         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE neuro_closer_messages (
  id          SERIAL PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES neuro_closer_sessions(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_neuro_closer_messages_session_id ON neuro_closer_messages(session_id);

-- Distingue les leads captes par l'agent de ceux venus du formulaire de contact classique.
ALTER TABLE leads ADD COLUMN source TEXT NOT NULL DEFAULT 'contact_form' CHECK (source IN ('contact_form', 'neuro_closer'));
ALTER TABLE leads ADD COLUMN neuro_closer_session_id INTEGER REFERENCES neuro_closer_sessions(id) ON DELETE SET NULL;
