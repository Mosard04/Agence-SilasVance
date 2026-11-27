-- Historique temporel pour le risque de désabonnement — corrige la limite
-- signalée (le score ne captait qu'un état figé, pas une dégradation dans le
-- temps). Reste sur PostgreSQL : ce projet n'a jamais utilisé qu'une seule base
-- de données (voir migrations/001_init.sql) — ajouter MySQL en parallèle serait
-- un chantier d'infrastructure à part entière, sans lien avec le vrai besoin ici
-- (un historique, pas un second moteur de BDD).

-- updated_at + trigger générique "touche à chaque UPDATE", posé sur les 4 tables
-- qui alimentent le score — pour permettre de mesurer une VRAIE stagnation plus
-- tard. Honnêteté : aujourd'hui, RIEN dans le code n'UPDATE jamais projects,
-- calendar_items ni chatbot_stats (seul invoices.ad_budget_usd/agency_fee_usd
-- l'est, voir la route POST /invoices/:id/breakdown) — ces colonnes resteront
-- donc égales à la date de création tant qu'aucune fonctionnalité ne modifie ces
-- lignes. Le VRAI moteur de tendance ci-dessous (client_risk_history) ne dépend
-- pas de ça : il prend un instantané du score chaque jour, indépendamment.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE projects ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE calendar_items ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE TRIGGER trg_calendar_items_updated_at BEFORE UPDATE ON calendar_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE invoices ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE chatbot_stats ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE TRIGGER trg_chatbot_stats_updated_at BEFORE UPDATE ON chatbot_stats
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Instantané du score PAR JOUR ET PAR CLIENT (voir server/lib/churnScheduler.js,
-- exécuté une fois par jour depuis server.js) — permet enfin de mesurer une
-- tendance (score qui monte sur 7/30 jours), pas juste l'état du jour. Une seule
-- ligne par client et par jour (UNIQUE), donc rejouer le balayage le même jour ne
-- duplique rien.
CREATE TABLE client_risk_history (
  id            SERIAL PRIMARY KEY,
  client_id     INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  score         SMALLINT NOT NULL,
  level         TEXT NOT NULL,
  factors       JSONB NOT NULL DEFAULT '[]',
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, snapshot_date)
);
CREATE INDEX idx_client_risk_history_client_date ON client_risk_history(client_id, snapshot_date);

-- File de messages de suivi proposés par l'agent Mastra quand un client FRANCHIT
-- le seuil de risque (score >= 50 alors qu'il était en dessous) — jamais envoyé
-- automatiquement : aucun canal d'envoi réel (email/WhatsApp) n'est configuré
-- dans ce projet (voir server/.env.example, SMTP_* jamais branché) — un
-- brouillon, relu et envoyé à la main par l'admin, même principe que le
-- Human-in-the-Loop Discord déjà en place pour le Gatekeeper et les actions pub.
CREATE TABLE client_outreach_log (
  id            SERIAL PRIMARY KEY,
  client_id     INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  trigger_score SMALLINT NOT NULL,
  draft_message TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'sent', 'dismissed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at    TIMESTAMPTZ
);
CREATE INDEX idx_client_outreach_log_client_created ON client_outreach_log(client_id, created_at);
