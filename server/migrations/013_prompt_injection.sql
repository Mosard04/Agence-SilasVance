-- Détection de prompt injection : compte les tentatives détectées par
-- lib/promptInjectionDetector.js sur chaque session — au-delà du seuil
-- (MAX_INJECTION_ATTEMPTS dans les routes), la conversation se termine
-- proprement plutôt que de continuer à dépenser des appels Claude sur une
-- session manifestement hostile. Chaque détection est aussi journalisée dans
-- le journal d'audit immuable existant (audit_logs), visible dans l'onglet
-- admin "Journal d'audit" sans UI dédiée.
ALTER TABLE neuro_closer_sessions ADD COLUMN injection_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE creator_gatekeeper_sessions ADD COLUMN injection_attempts INTEGER NOT NULL DEFAULT 0;
