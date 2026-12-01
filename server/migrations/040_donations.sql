-- Pages de collecte de fonds/dons — réutilise les 4 passerelles de paiement
-- réelles déjà construites (migrations/031_real_payments.sql,
-- 032_wallet_natcash.sql), même discipline : jamais de statut "payé" sur la
-- foi d'une simple redirection, toujours une vérification serveur (capture
-- PayPal, vérification MonCash/Natcash, webhook Stripe signé).
CREATE TABLE donation_pages (
  id                     SERIAL PRIMARY KEY,
  slug                   TEXT NOT NULL UNIQUE,
  title                  TEXT NOT NULL,
  description            TEXT NOT NULL DEFAULT '',
  cover_image_url        TEXT,
  suggested_amounts_usd  NUMERIC(12,2)[] NOT NULL DEFAULT '{10,25,50,100}',
  status                 TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE donations (
  id                SERIAL PRIMARY KEY,
  donation_page_id  INTEGER NOT NULL REFERENCES donation_pages(id) ON DELETE CASCADE,
  donor_name        TEXT NOT NULL DEFAULT '',
  donor_email       TEXT NOT NULL,
  amount_usd        NUMERIC(12,2) NOT NULL CHECK (amount_usd > 0),
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  payment_provider  TEXT CHECK (payment_provider IS NULL OR payment_provider IN ('stripe', 'paypal', 'moncash', 'natcash')),
  payment_reference TEXT,
  payment_url       TEXT,
  receipt_token     TEXT NOT NULL UNIQUE,  -- lien d'accès personnel au reçu PDF, jamais une liste publique
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at      TIMESTAMPTZ
);
CREATE INDEX idx_donations_page ON donations(donation_page_id, created_at DESC);
