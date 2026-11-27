-- Journalisation immuable : chaîne de hachage (chaque ligne inclut le hash de la
-- précédente, calculé côté application avant insertion — voir middleware/security.js
-- et lib/auditChain.js) + un déclencheur base de données qui bloque toute
-- modification ou suppression, quel que soit le rôle qui l'exécute. Une altération
-- après coup (même par un accès direct à la base, en contournant l'application)
-- casse la chaîne de façon détectable (voir GET /api/admin/audit-logs/verify).
--
-- "extra_hash" (pas "extra" directement) sert de maillon dans la chaîne : JSONB peut
-- réordonner les clés au stockage, ce qui casserait une vérification naïve basée sur
-- une re-sérialisation. extra_hash est un simple hex figé, lui, insensible à ça.
ALTER TABLE audit_logs ADD COLUMN prev_hash  TEXT;
ALTER TABLE audit_logs ADD COLUMN row_hash   TEXT;
ALTER TABLE audit_logs ADD COLUMN extra_hash TEXT;

CREATE OR REPLACE FUNCTION audit_logs_block_write() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs est immuable : % interdit (rôle : %).', TG_OP, current_user;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_block_write();
