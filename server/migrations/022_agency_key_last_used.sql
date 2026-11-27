-- Hygiène des clés API d'agence : détecter une clé morte/jamais utilisée pour
-- pouvoir la révoquer, plutôt que de la laisser traîner indéfiniment valide.
-- Pattern vu dans un dépôt de référence externe (ApiKeyGuard : mise à jour
-- fire-and-forget de lastUsedAt à chaque authentification réussie) — adapté ici
-- à agencies.api_key_hash (voir migrations/020_mastra_multitenant.sql et
-- server/middleware/agencyAuth.js). Pas de colonne expires_at : ce projet n'a
-- qu'une seule agence locataire active (bootstrap "Zile Group"), une expiration
-- forcée serait une anticipation d'un besoin qui n'existe pas encore.
ALTER TABLE agencies ADD COLUMN last_used_at TIMESTAMPTZ;
