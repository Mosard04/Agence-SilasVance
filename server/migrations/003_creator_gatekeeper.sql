-- Gatekeeper IA du reseau Createurs Elite : remplace l'inscription libre du Hub
-- par un entretien conversationnel note (0-100) qui decide seul (ou escalade a l'admin).

ALTER TABLE creator_applications ADD COLUMN score SMALLINT CHECK (score IS NULL OR (score >= 0 AND score <= 100));
ALTER TABLE creator_applications ADD COLUMN score_breakdown JSONB;
ALTER TABLE creator_applications ADD COLUMN country TEXT;
ALTER TABLE creator_applications ADD COLUMN engagement_rate NUMERIC(5,2);
ALTER TABLE creator_applications ADD COLUMN auto_decision TEXT CHECK (auto_decision IN ('approuve_auto', 'refuse_auto', 'manuel'));

CREATE TABLE creator_gatekeeper_sessions (
  id              SERIAL PRIMARY KEY,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  application_id  INTEGER REFERENCES creator_applications(id) ON DELETE SET NULL,
  message_count   INTEGER NOT NULL DEFAULT 0,
  ip_hash         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE creator_gatekeeper_messages (
  id          SERIAL PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES creator_gatekeeper_sessions(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_creator_gatekeeper_messages_session_id ON creator_gatekeeper_messages(session_id);
