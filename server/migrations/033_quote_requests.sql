-- Configurateur de devis interactif (site public) — un prospect choisit un
-- département + un forfait + des options, voit une fourchette de prix calculée
-- CÔTÉ SERVEUR (voir lib/quoteConfigurator.js — jamais confiance dans un prix
-- envoyé par le navigateur), puis laisse ses coordonnées pour recevoir le devis
-- détaillé. Capturé comme une fiche structurée, visible en admin à côté des
-- leads classiques.
CREATE TABLE quote_requests (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  company         TEXT NOT NULL DEFAULT '',
  phone           TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL DEFAULT '',
  department      TEXT NOT NULL CHECK (department IN ('marketing', 'automation', 'dev')),
  tier_key        TEXT NOT NULL,
  addon_keys      JSONB NOT NULL DEFAULT '[]',
  estimated_min_usd NUMERIC(12,2) NOT NULL,
  estimated_max_usd NUMERIC(12,2) NOT NULL,
  billing_period  TEXT NOT NULL CHECK (billing_period IN ('monthly', 'once')),
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'converted', 'declined')),
  ip_hash         TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_quote_requests_created ON quote_requests(created_at DESC);
