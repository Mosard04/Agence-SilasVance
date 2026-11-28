-- Alliances B2B ponctuelles avec d'autres agences (cahier des charges, Pilier 3
-- "Agence-Réseau" : "Création de partenariats B2B : alliances ponctuelles avec
-- d'autres agences ou studios (en Haïti ou à l'étranger) pour soumissionner
-- ensemble sur de grands projets multisectoriels").
--
-- Distinct de DEUX concepts déjà construits qui pourraient sembler proches :
--   - freelancers (migration 025) : des consultants INDIVIDUELS payés à la
--     mission, pas des agences paires.
--   - agencies (migration 020, système Mastra) : une relation fournisseur/client
--     où une autre agence LOUE nos outils IA — ici au contraire, Zile Group et
--     l'agence partenaire sont sur un pied d'égalité, associées pour répondre
--     ENSEMBLE à un appel d'offres commun, aucun argent ne transite entre elles
--     via ce système.
CREATE TABLE alliance_agencies (
  id                   SERIAL PRIMARY KEY,
  agency_name          TEXT NOT NULL,
  contact_name         TEXT NOT NULL DEFAULT '',
  email                TEXT NOT NULL,
  country              TEXT NOT NULL DEFAULT '',
  expertise            TEXT NOT NULL, -- ex: "développement web", "énergie", "industrie lourde", "finance complexe"
  relationship_status  TEXT NOT NULL DEFAULT 'prospection' CHECK (relationship_status IN ('prospection', 'actif', 'inactif')),
  notes                TEXT NOT NULL DEFAULT '',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (email)
);

-- Un "joint bid" = un grand projet multisectoriel ciblé, pour lequel une ou
-- plusieurs agences alliées sont associées à la soumission (voir
-- joint_bid_allies ci-dessous, relation many-to-many : un dossier peut
-- nécessiter plusieurs expertises alliées à la fois).
CREATE TABLE joint_bids (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  sector      TEXT NOT NULL,
  client_name TEXT NOT NULL DEFAULT '', -- l'entité qui lance l'appel d'offres, si connue
  description TEXT NOT NULL DEFAULT '',
  deadline    DATE,
  status      TEXT NOT NULL DEFAULT 'identifie' CHECK (status IN ('identifie', 'en_preparation', 'soumis', 'gagne', 'perdu')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Réutilise la fonction set_updated_at() déjà créée en migration 021.
CREATE TRIGGER trg_joint_bids_updated_at BEFORE UPDATE ON joint_bids
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE joint_bid_allies (
  joint_bid_id       INTEGER NOT NULL REFERENCES joint_bids(id) ON DELETE CASCADE,
  alliance_agency_id INTEGER NOT NULL REFERENCES alliance_agencies(id) ON DELETE CASCADE,
  PRIMARY KEY (joint_bid_id, alliance_agency_id)
);
