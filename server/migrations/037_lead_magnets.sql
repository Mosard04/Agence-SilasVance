-- Lead magnets (ebooks/guides/checklists/templates) — contenu téléchargeable
-- réellement VERROUILLÉ derrière une capture d'e-mail (pas un simple lien
-- public : sans ça, "verrouiller" un PDF ne veut rien dire). Le fichier est
-- stocké comme pour le coffre documentaire (migrations/034_client_documents.sql) :
-- nom aléatoire sur disque, jamais le nom original, type réel vérifié par ses
-- octets. Chaque déverrouillage crée un jeton d'accès à usage personnel —
-- jamais un lien de téléchargement public et partageable sans capture.
CREATE TABLE lead_magnets (
  id              SERIAL PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  type            TEXT NOT NULL DEFAULT 'ebook' CHECK (type IN ('ebook', 'guide', 'checklist', 'template')),
  filename        TEXT NOT NULL,
  original_name   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE lead_magnet_downloads (
  id              SERIAL PRIMARY KEY,
  lead_magnet_id  INTEGER NOT NULL REFERENCES lead_magnets(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  company         TEXT NOT NULL DEFAULT '',
  access_token    TEXT NOT NULL UNIQUE,
  ip_hash         TEXT,
  downloaded_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_lead_magnet_downloads_magnet ON lead_magnet_downloads(lead_magnet_id, created_at DESC);
