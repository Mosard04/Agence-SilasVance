-- Adapte quote_requests aux 15 modèles (remplace l'ancien département/forfait
-- unique, voir config/pricingModels.js) et crée candidates pour le pôle
-- Recrutement RH (M5-M7) — scoring manuel aujourd'hui, voir TODO_ECOSYSTEM.md
-- pour l'automatisation future, non construite ici.

ALTER TABLE quote_requests DROP CONSTRAINT quote_requests_department_check;
ALTER TABLE quote_requests ALTER COLUMN department DROP NOT NULL;
ALTER TABLE quote_requests ALTER COLUMN tier_key DROP NOT NULL;
ALTER TABLE quote_requests DROP CONSTRAINT quote_requests_billing_period_check;
ALTER TABLE quote_requests ADD CONSTRAINT quote_requests_billing_period_check
  CHECK (billing_period = ANY (ARRAY['monthly'::text, 'once'::text, 'mixed'::text]));

ALTER TABLE quote_requests ADD COLUMN model_key TEXT CHECK (model_key IN
  ('M1','M2','M3','M4','M5','M6','M7','M8','M9','M10','M11','M12','M13','M14','M15'));
ALTER TABLE quote_requests ADD COLUMN zone TEXT CHECK (zone IN ('haiti', 'na_diaspora', 'europe'));

CREATE TABLE candidates (
  id             SERIAL PRIMARY KEY,
  model_key      TEXT NOT NULL CHECK (model_key IN ('M5', 'M6', 'M7')),
  client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL, -- pour quel client ce candidat est recruté, si connu
  name           TEXT NOT NULL,
  email          TEXT NOT NULL,
  phone          TEXT NOT NULL DEFAULT '',
  position_title TEXT NOT NULL DEFAULT '',
  score          INTEGER CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  criteria       JSONB NOT NULL DEFAULT '[]', -- grille de critères évalués manuellement, voir M6 (scoring > 80/100)
  status         TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'screening', 'qualified', 'rejected', 'placed')),
  notes          TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_candidates_client ON candidates(client_id);
CREATE INDEX idx_candidates_status ON candidates(status);

CREATE TRIGGER trg_candidates_updated_at BEFORE UPDATE ON candidates
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
