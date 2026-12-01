-- Google Business Profile — fiches établissement + avis (voir lib/googleBusinessProfile.js).
-- Chaque connexion OAuth a son PROPRE refresh_token (pas un secret global comme
-- secretsStore.js) : chiffré directement via lib/vault.js (même primitive
-- AES-256-GCM, utilisée ici sans passer par la table vault_secrets puisque la
-- clé n'est pas un nom fixe mais une valeur par ligne).
CREATE TABLE gbp_connections (
  id                SERIAL PRIMARY KEY,
  client_id         INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  account_name      TEXT NOT NULL,          -- "accounts/{accountId}"
  location_name     TEXT NOT NULL,          -- "accounts/{accountId}/locations/{locationId}"
  location_title    TEXT NOT NULL DEFAULT '',
  refresh_token_enc TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE gbp_reviews (
  id                  SERIAL PRIMARY KEY,
  connection_id       INTEGER NOT NULL REFERENCES gbp_connections(id) ON DELETE CASCADE,
  review_name         TEXT NOT NULL UNIQUE,  -- "accounts/*/locations/*/reviews/*" (identifiant Google)
  reviewer_name       TEXT NOT NULL DEFAULT '',
  star_rating         TEXT NOT NULL,         -- ONE..FIVE (enum Google tel quel)
  comment             TEXT NOT NULL DEFAULT '',
  reply_comment       TEXT,
  review_create_time  TIMESTAMPTZ,
  synced_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_gbp_reviews_connection ON gbp_reviews(connection_id, review_create_time DESC);
