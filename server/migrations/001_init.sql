-- Schéma PostgreSQL — remplace server/empire.json (lowdb).
-- Reflète fidèlement les champs déjà utilisés dans server/routes et server/middleware
-- (voir server/migrate-to-postgres.js pour l'import des données existantes).

CREATE TABLE clients (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE users ( -- comptes Espace Client
  id              SERIAL PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  password_algo   TEXT NOT NULL DEFAULT 'bcrypt', -- 'bcrypt' | 'argon2' — bascule au prochain login reussi
  name            TEXT NOT NULL,
  client_id       INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  token_version   INTEGER NOT NULL DEFAULT 0,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  lock_until      TIMESTAMPTZ
);
CREATE INDEX idx_users_client_id ON users(client_id);

CREATE TABLE admins (
  id                SERIAL PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE,
  password_hash     TEXT NOT NULL,
  password_algo     TEXT NOT NULL DEFAULT 'bcrypt',
  name              TEXT NOT NULL,
  token_version     INTEGER NOT NULL DEFAULT 0,
  failed_attempts   INTEGER NOT NULL DEFAULT 0,
  lock_until        TIMESTAMPTZ,
  totp_enabled      BOOLEAN NOT NULL DEFAULT false,
  totp_secret_enc   TEXT,
  totp_pending_enc  TEXT,
  totp_last_step    BIGINT NOT NULL DEFAULT 0,
  recovery_hashes   TEXT[] NOT NULL DEFAULT '{}'
);

-- Table unique pour partenaires ET créateurs/influenceurs (même flux d'auth/commission dans le code actuel).
-- Les colonnes creator_* restent NULL pour un partenaire classique. Candidat à une normalisation
-- ultérieure (table creator_profile séparée) une fois le modèle métier stabilisé.
CREATE TABLE partners (
  id                SERIAL PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE,
  password_hash     TEXT NOT NULL,
  password_algo     TEXT NOT NULL DEFAULT 'bcrypt',
  name              TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT '',
  department        TEXT NOT NULL DEFAULT '',
  commission_rate   NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (commission_rate >= 0 AND commission_rate <= 100),
  active            BOOLEAN NOT NULL DEFAULT true,
  token_version     INTEGER NOT NULL DEFAULT 0,
  failed_attempts   INTEGER NOT NULL DEFAULT 0,
  lock_until        TIMESTAMPTZ,
  -- Extension créateur/influenceur (type = 'creator')
  type              TEXT NOT NULL DEFAULT 'partner' CHECK (type IN ('partner', 'creator')),
  niche             TEXT,
  instagram         TEXT,
  tiktok            TEXT,
  followers         INTEGER,
  points            INTEGER NOT NULL DEFAULT 0,
  tier              TEXT,
  verified          BOOLEAN NOT NULL DEFAULT false,
  public_opt_in     BOOLEAN NOT NULL DEFAULT false,
  deposit_amount    NUMERIC(10,2),
  deposit_status    TEXT CHECK (deposit_status IN ('en_attente', 'recue', 'remboursee'))
);

CREATE TABLE projects (
  id        SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  branch    TEXT NOT NULL, -- 'marketing' | 'automation' | ...
  status    TEXT NOT NULL,
  progress  SMALLINT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100)
);
CREATE INDEX idx_projects_client_id ON projects(client_id);

CREATE TABLE deliverables (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  status      TEXT NOT NULL
);
CREATE INDEX idx_deliverables_project_id ON deliverables(project_id);

CREATE TABLE invoices (
  id        SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  code      TEXT NOT NULL UNIQUE,
  amount    NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency  TEXT NOT NULL DEFAULT 'USD',
  status    TEXT NOT NULL DEFAULT 'pending', -- 'paid' | 'pending' | 'late'
  due_date  DATE
);
CREATE INDEX idx_invoices_client_id ON invoices(client_id);

CREATE TABLE calendar_items (
  id        SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  date      DATE NOT NULL,
  content   TEXT NOT NULL,
  status    TEXT NOT NULL
);
CREATE INDEX idx_calendar_items_client_id ON calendar_items(client_id);

CREATE TABLE chatbot_stats (
  client_id     INTEGER PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
  handled       INTEGER NOT NULL DEFAULT 0,
  avg_reply     TEXT NOT NULL DEFAULT '—',
  satisfaction  TEXT NOT NULL DEFAULT '—'
);

CREATE TABLE leads (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  company     TEXT NOT NULL DEFAULT '',
  branch      TEXT NOT NULL DEFAULT 'both' CHECK (branch IN ('marketing', 'automation', 'both')),
  message     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new',
  ip_hash     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_leads_email_created ON leads(email, created_at);
CREATE INDEX idx_leads_created_at ON leads(created_at);

CREATE TABLE audits ( -- "Audit Boomerang"
  id          SERIAL PRIMARY KEY,
  company     TEXT NOT NULL,
  website     TEXT NOT NULL DEFAULT '',
  challenge   TEXT,
  revenue     TEXT NOT NULL,
  wants_zoom  BOOLEAN NOT NULL DEFAULT false,
  objection   TEXT,
  email       TEXT NOT NULL,
  audit_type  TEXT NOT NULL, -- 'standard' | 'personalized'
  status      TEXT NOT NULL DEFAULT 'new',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE stats ( -- bandeau compteur public du site (une seule ligne, id=1)
  id                 SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hours_destroyed    NUMERIC NOT NULL DEFAULT 0,
  revenue_generated  NUMERIC NOT NULL DEFAULT 0,
  errors_avoided     NUMERIC NOT NULL DEFAULT 0,
  month              TEXT NOT NULL
);

CREATE TABLE commission_events (
  id            SERIAL PRIMARY KEY,
  partner_id    INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  invoice_id    INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description   TEXT NOT NULL DEFAULT '',
  payout_status TEXT NOT NULL DEFAULT 'not_paid' CHECK (payout_status IN ('not_paid', 'paid_out')),
  paid_out_at   TIMESTAMPTZ,
  UNIQUE (partner_id, invoice_id) -- empeche la double commission sur une meme facture
);
CREATE INDEX idx_commission_events_partner_id ON commission_events(partner_id);

CREATE TABLE videos (
  id            SERIAL PRIMARY KEY,
  partner_id    INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  partner_name  TEXT NOT NULL,
  client        TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  platform      TEXT NOT NULL DEFAULT 'non précisé',
  filename      TEXT NOT NULL,
  original_name TEXT NOT NULL,
  size          BIGINT NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'submitted', -- submitted|in_review|approved|published|rejected
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_videos_partner_id_status ON videos(partner_id, status);

CREATE TABLE missions ( -- missions UGC / Influence
  id              SERIAL PRIMARY KEY,
  creator_id      INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  client          TEXT NOT NULL,
  type            TEXT NOT NULL CHECK (type IN ('UGC', 'Influence')),
  description     TEXT NOT NULL DEFAULT '',
  agreed_amount   NUMERIC(10,2) NOT NULL CHECK (agreed_amount > 0),
  status          TEXT NOT NULL DEFAULT 'assignee', -- assignee|livre|valide|paye
  deliverable_url TEXT NOT NULL DEFAULT '',
  points_awarded  BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_missions_creator_id ON missions(creator_id);

CREATE TABLE creator_applications (
  id              SERIAL PRIMARY KEY,
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  email           TEXT NOT NULL,
  phone           TEXT NOT NULL DEFAULT '',
  instagram       TEXT NOT NULL DEFAULT '',
  tiktok          TEXT NOT NULL DEFAULT '',
  niche           TEXT NOT NULL,
  followers       INTEGER NOT NULL DEFAULT 0,
  referred_by     TEXT NOT NULL DEFAULT '',
  public_opt_in   BOOLEAN NOT NULL DEFAULT false,
  accepted_charter BOOLEAN NOT NULL DEFAULT true,
  status          TEXT NOT NULL DEFAULT 'en_attente', -- en_attente|approuve|refuse
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- Creator Hub (aimant createurs, acces libre et gratuit a l'inscription) ----

CREATE TABLE creators (
  id                SERIAL PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE,
  password_hash     TEXT NOT NULL,
  password_algo     TEXT NOT NULL DEFAULT 'bcrypt',
  name              TEXT NOT NULL,
  handle            TEXT NOT NULL DEFAULT '',
  niche             TEXT NOT NULL DEFAULT '',
  platforms         TEXT[] NOT NULL DEFAULT '{}',
  country           TEXT NOT NULL DEFAULT '',
  plan              TEXT NOT NULL DEFAULT 'free',
  marketing_consent BOOLEAN NOT NULL DEFAULT false,
  failed_attempts   INTEGER NOT NULL DEFAULT 0,
  lock_until        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE creator_scripts (
  id            SERIAL PRIMARY KEY,
  creator_id    INTEGER NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  niche         TEXT NOT NULL DEFAULT '',
  topic         TEXT NOT NULL DEFAULT '',
  hook_type     TEXT,
  duration_sec  INTEGER NOT NULL,
  cta_type      TEXT,
  text          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_creator_scripts_creator_created ON creator_scripts(creator_id, created_at);

CREATE TABLE creator_scores (
  id          SERIAL PRIMARY KEY,
  creator_id  INTEGER NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  inputs      JSONB NOT NULL,
  total       SMALLINT NOT NULL,
  parts       JSONB NOT NULL,
  verified    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_creator_scores_creator_id ON creator_scores(creator_id);

CREATE TABLE escrow_missions (
  id              SERIAL PRIMARY KEY,
  title           TEXT NOT NULL,
  amount          NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency        TEXT NOT NULL DEFAULT 'USD',
  brand_client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  creator_id      INTEGER NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'published', -- published|funded|delivered|validated|released|disputed|cancelled
  deliverable_url TEXT,
  dispute_reason  TEXT,
  provider_ref    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  funded_at       TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,
  validated_at    TIMESTAMPTZ,
  released_at     TIMESTAMPTZ
);
CREATE INDEX idx_escrow_missions_creator_id ON escrow_missions(creator_id);

CREATE TABLE escrow_events (
  id          SERIAL PRIMARY KEY,
  escrow_id   INTEGER NOT NULL REFERENCES escrow_missions(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  actor_role  TEXT NOT NULL CHECK (actor_role IN ('brand', 'creator', 'admin', 'system')),
  note        TEXT NOT NULL DEFAULT '',
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_escrow_events_escrow_id ON escrow_events(escrow_id);

CREATE TABLE subscriptions (
  id            SERIAL PRIMARY KEY,
  creator_id    INTEGER NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  plan          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending_payment', -- pending_payment|active|cancelled|past_due
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  provider_ref  TEXT
);
CREATE INDEX idx_subscriptions_creator_id ON subscriptions(creator_id);

CREATE TABLE assets (
  id                SERIAL PRIMARY KEY,
  category          TEXT NOT NULL,
  name              TEXT NOT NULL,
  settings          TEXT NOT NULL,
  tag               TEXT NOT NULL DEFAULT '',
  plan_required     TEXT NOT NULL DEFAULT 'free',
  file_url          TEXT,
  license_verified  BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE trend_reports (
  id              SERIAL PRIMARY KEY,
  quarter         TEXT NOT NULL,
  is_illustrative BOOLEAN NOT NULL DEFAULT true,
  published       BOOLEAN NOT NULL DEFAULT false,
  items           JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- Journal d'audit immuable (remplace server/logs/security.log) ----
CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  ts          TIMESTAMPTZ NOT NULL DEFAULT now(),
  event       TEXT NOT NULL,
  ip          TEXT,
  actor_type  TEXT, -- 'client' | 'admin' | 'partner' | 'creator' | null
  actor_id    INTEGER,
  extra       JSONB
);
CREATE INDEX idx_audit_logs_ts ON audit_logs(ts);
CREATE INDEX idx_audit_logs_event ON audit_logs(event);
-- Immutabilite applicative : aucune route de l'app n'expose UPDATE/DELETE sur audit_logs.
-- Pour une vraie garantie au niveau base, revoquer UPDATE/DELETE au role applicatif une fois
-- le role de service cree (ex: REVOKE UPDATE, DELETE ON audit_logs FROM zile_app;).
