-- Coffre-fort générique : secrets opérationnels chiffrés au repos (AES-256-GCM,
-- voir server/lib/vault.js) plutôt qu'en clair dans .env. DATABASE_URL, JWT_SECRET
-- et VAULT_KEYS eux-mêmes ne peuvent PAS vivre ici (paradoxe de l'amorçage : il
-- faut déjà DATABASE_URL pour atteindre cette table, et VAULT_KEYS pour déchiffrer
-- son contenu) — ils restent des secrets racine à protéger côté hébergeur.
CREATE TABLE vault_secrets (
  name       TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
