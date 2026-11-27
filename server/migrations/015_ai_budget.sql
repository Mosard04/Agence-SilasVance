-- Coupe-circuit budgétaire : une limite mensuelle en USD par "périmètre" (agence ou
-- client), vérifiée AVANT chaque appel à Claude — si la limite du mois est déjà
-- atteinte, l'appel est refusé avant de coûter quoi que ce soit (voir
-- server/lib/budgetGuard.js). Portée générique dès le départ (scope_type 'client'
-- prêt à l'emploi), mais SEULE la portée 'agency'/'default' est branchée aujourd'hui :
-- les deux agents en service (Neuro-Closer, Gatekeeper) servent l'agence elle-même,
-- pas un client spécifique — pas encore d'agent IA par client dans ce projet.
CREATE TABLE ai_budgets (
  id                SERIAL PRIMARY KEY,
  scope_type        TEXT NOT NULL CHECK (scope_type IN ('agency', 'client')),
  scope_id          TEXT NOT NULL DEFAULT 'default',
  monthly_limit_usd NUMERIC(10,2) NOT NULL CHECK (monthly_limit_usd > 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (scope_type, scope_id)
);

-- Journal de dépense réelle, ligne par appel Claude — le total du mois en cours
-- (SUM filtré sur created_at >= date_trunc('month', now())) EST la dépense du mois,
-- pas de job de remise à zéro à prévoir : le filtre temporel fait le travail.
CREATE TABLE ai_spend_log (
  id            SERIAL PRIMARY KEY,
  scope_type    TEXT NOT NULL,
  scope_id      TEXT NOT NULL,
  agent         TEXT NOT NULL,
  model         TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd      NUMERIC(12,6) NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ai_spend_log_scope_created ON ai_spend_log(scope_type, scope_id, created_at);
