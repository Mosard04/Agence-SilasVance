-- Human-in-the-Loop : avant de créer automatiquement un compte Créateur Élite
-- (score >= seuil d'auto-approbation), on marque la candidature "en attente d'une
-- décision humaine" et on envoie une alerte Discord avec des boutons Approuver /
-- Modifier (voir server/lib/discordHitl.js et routes/creatorGatekeeper.js).
ALTER TABLE creator_applications DROP CONSTRAINT IF EXISTS creator_applications_auto_decision_check;
ALTER TABLE creator_applications ADD CONSTRAINT creator_applications_auto_decision_check
  CHECK (auto_decision IN ('approuve_auto', 'refuse_auto', 'manuel', 'pending_hitl', 'approuve_hitl'));

ALTER TABLE creator_applications ADD COLUMN hitl_token TEXT;
ALTER TABLE creator_applications ADD COLUMN hitl_token_expires_at TIMESTAMPTZ;
