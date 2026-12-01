-- Ferme l'écart identifié dans TODO_ECOSYSTEM.md : jusqu'ici un message WhatsApp
-- entrant était juste stocké (voir migrations/038_whatsapp.sql, server.js webhook),
-- rien ne répondait. Cette migration ajoute la mémoire de conversation nécessaire
-- pour que la même logique que le Neuro-Closer (voir routes/neuroCloser.js) puisse
-- répondre sur WhatsApp — un numéro pour l'instant (celui de Zile Group), pas de
-- multi-tenant par client (voir CAHIER_DES_CHARGES_WHATSAPP_MULTITENANT.md pour cette
-- étape future, volontairement pas construite ici).
--
-- Clé de conversation = from_number (pas de cookie/session côté WhatsApp, voir
-- CAHIER_DES_CHARGES_WHATSAPP_AGENT_CLIENT.md, section "Continuité de conversation
-- sans session de navigateur").
CREATE TABLE whatsapp_agent_sessions (
  id              SERIAL PRIMARY KEY,
  from_number     TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'qualified', 'abandoned')),
  sector          TEXT,
  pole            TEXT CHECK (pole IN ('marketing', 'automation', 'dev', NULL)),
  pain_point      TEXT,
  urgency         TEXT,
  contact_name    TEXT,
  contact_email   TEXT,
  contact_company TEXT,
  message_count   INTEGER NOT NULL DEFAULT 0,
  injection_attempts INTEGER NOT NULL DEFAULT 0,
  pii_map         JSONB NOT NULL DEFAULT '{}', -- même anonymisation que neuro_closer_sessions.pii_map
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE leads DROP CONSTRAINT leads_source_check;
ALTER TABLE leads ADD CONSTRAINT leads_source_check CHECK (source IN ('contact_form', 'neuro_closer', 'whatsapp_agent'));
ALTER TABLE leads ADD COLUMN whatsapp_agent_session_id INTEGER REFERENCES whatsapp_agent_sessions(id) ON DELETE SET NULL;
