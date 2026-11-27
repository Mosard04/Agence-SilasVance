-- Anonymisation PII avant appel LLM : avant d'envoyer l'historique de conversation à
-- Claude, les e-mails/téléphones détectés sont remplacés par des jetons stables
-- ([EMAIL_1], [TEL_1]...) — voir server/lib/piiAnonymizer.js. Cette colonne retient la
-- correspondance jeton <-> vraie valeur pour toute la durée de la session, afin que le
-- MÊME jeton soit réutilisé d'un tour à l'autre (sinon Claude perdrait le fil) et que
-- la vraie valeur puisse être restituée quand l'outil (capture_lead/finalize_application)
-- la retourne dans ses arguments.
ALTER TABLE neuro_closer_sessions ADD COLUMN pii_map JSONB NOT NULL DEFAULT '{}';
ALTER TABLE creator_gatekeeper_sessions ADD COLUMN pii_map JSONB NOT NULL DEFAULT '{}';
