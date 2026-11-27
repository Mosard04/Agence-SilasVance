-- Fatigue publicitaire (Meta Ads) : connecte le compte publicitaire d'un client pour
-- suivre fréquence + CTR par campagne et repérer une créative fatiguée.
--
-- Connexion MANUELLE pour l'instant : le vrai flux OAuth "Se connecter avec Facebook"
-- demande l'App Review de Meta (permission ads_read hors de ta propre équipe) + la
-- Vérification d'Entreprise — un processus que SEUL toi peux déclencher (voir le bloc
-- de commentaires dans server/.env.example). En attendant cette approbation, l'admin
-- colle ici l'identifiant du compte pub + un token généré manuellement dans Meta
-- Business Manager (ex: System User, pour un accès qui n'expire pas).
--
-- Le token lui-même n'est JAMAIS stocké en clair dans cette table — il vit chiffré
-- dans vault_secrets (server/lib/secretsStore.js) sous la clé 'meta_ads_token:<id>'.
CREATE TABLE client_ad_accounts (
  id            SERIAL PRIMARY KEY,
  client_id     INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  platform      TEXT NOT NULL DEFAULT 'meta' CHECK (platform IN ('meta')),
  ad_account_id TEXT NOT NULL, -- ex: 'act_123456789012'
  label         TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, platform, ad_account_id)
);
CREATE INDEX idx_client_ad_accounts_client_id ON client_ad_accounts(client_id);
