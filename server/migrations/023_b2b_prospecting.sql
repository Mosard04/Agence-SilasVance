-- Prospection B2B par cold-email (cahier des charges : Pilier 2 "Pôle Digital,
-- Prospection B2B & CRM", Étape 3 de la feuille de route "automatiser la
-- prospection"). Portée par agence (agency_id), comme clients/mastra_rag_documents —
-- même bootstrap "Zile Group" par défaut, prêt pour la sous-location future de
-- l'outil à d'autres agences locataires (Pilier 4 / Étape 4 du cahier des charges)
-- sans retouche de schéma le jour où ça s'ouvrira vraiment.
CREATE TABLE b2b_prospects (
  id            SERIAL PRIMARY KEY,
  agency_id     INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  company_name  TEXT NOT NULL,
  contact_name  TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL,
  sector        TEXT NOT NULL DEFAULT '',
  country       TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'replied', 'meeting', 'won', 'lost')),
  notes         TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, email)
);
CREATE INDEX idx_b2b_prospects_agency_status ON b2b_prospects(agency_id, status);

-- Réutilise la fonction set_updated_at() déjà créée en migration 021.
CREATE TRIGGER trg_b2b_prospects_updated_at BEFORE UPDATE ON b2b_prospects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Même philosophie Human-in-the-Loop que client_outreach_log (migration 021) :
-- l'agent Mastra REND un brouillon (sujet + corps), jamais un envoi automatique.
-- sequence_step distingue le premier contact (1) des relances (2, 3...) — voir
-- lib/b2bProspectingScheduler.js pour la cadence.
CREATE TABLE b2b_outreach_log (
  id             SERIAL PRIMARY KEY,
  prospect_id    INTEGER NOT NULL REFERENCES b2b_prospects(id) ON DELETE CASCADE,
  sequence_step  SMALLINT NOT NULL DEFAULT 1,
  subject        TEXT NOT NULL,
  draft_body     TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'sent', 'dismissed', 'failed')),
  error          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at        TIMESTAMPTZ,
  decided_at     TIMESTAMPTZ
);
CREATE INDEX idx_b2b_outreach_log_prospect_created ON b2b_outreach_log(prospect_id, created_at);
