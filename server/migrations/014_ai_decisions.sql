-- Audit trail des décisions IA : pour chaque décision significative d'un agent
-- (lead capturé, candidature approuvée/refusée/escaladée...), garde le "pourquoi" en
-- langage naturel fourni PAR LE MODÈLE LUI-MÊME (le résumé qu'on lui demande déjà
-- dans ses outils capture_lead/finalize_application, mais qui était jusqu'ici jeté
-- après usage), les données structurées à l'appui, et le modèle qui a réellement
-- répondu (utile avec la bascule Sonnet->Haiku, voir lib/claude.js : response.model
-- dit lequel des deux a vraiment pris la décision, pas une supposition).
--
-- Table dédiée plutôt que de surcharger audit_logs (journal de SÉCURITÉ, public
-- différent — admin 'support' n'a normalement pas accès au journal de sécurité mais
-- DOIT pouvoir comprendre pourquoi un lead ou une candidature a été traité ainsi).
CREATE TABLE ai_decisions (
  id          SERIAL PRIMARY KEY,
  agent       TEXT NOT NULL CHECK (agent IN ('neuro_closer', 'gatekeeper')),
  session_id  INTEGER NOT NULL, -- neuro_closer_sessions.id ou creator_gatekeeper_sessions.id (pas de FK stricte : deux tables distinctes selon l'agent)
  decision    TEXT NOT NULL,
  reasoning   TEXT NOT NULL DEFAULT '',
  details     JSONB NOT NULL DEFAULT '{}',
  model       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ai_decisions_agent_session ON ai_decisions(agent, session_id);
CREATE INDEX idx_ai_decisions_created_at ON ai_decisions(created_at);
