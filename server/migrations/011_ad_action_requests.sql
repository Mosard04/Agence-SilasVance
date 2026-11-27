-- Actions qui dépensent/modifient réellement le compte publicitaire d'un client
-- (pause, reprise, changement de budget) : jamais exécutées directement depuis
-- l'Espace Admin — toujours un détour par une approbation humaine (Discord, même
-- mécanisme que le Gatekeeper, voir lib/discordHitl.js) avant d'appeler l'API Meta.
-- Une erreur ici dépenserait du vrai argent pour le client : zéro automatisation
-- silencieuse, même pour l'admin qui a demandé l'action.
CREATE TABLE ad_action_requests (
  id                        SERIAL PRIMARY KEY,
  client_ad_account_id     INTEGER NOT NULL REFERENCES client_ad_accounts(id) ON DELETE CASCADE,
  action_type               TEXT NOT NULL CHECK (action_type IN ('pause', 'resume', 'set_daily_budget')),
  entity_level              TEXT NOT NULL CHECK (entity_level IN ('campaign', 'adset', 'ad')),
  entity_id                 TEXT NOT NULL,
  entity_name                TEXT NOT NULL DEFAULT '',
  payload                   JSONB NOT NULL DEFAULT '{}',
  status                    TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rejected', 'executed', 'failed')),
  requested_by              TEXT NOT NULL DEFAULT '',
  decision_token            TEXT,
  decision_token_expires_at TIMESTAMPTZ,
  error_message             TEXT,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at                TIMESTAMPTZ
);
CREATE INDEX idx_ad_action_requests_account ON ad_action_requests(client_ad_account_id);
