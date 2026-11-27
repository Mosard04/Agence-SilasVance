-- Zero-Trust par route : JWT (déjà en place) + empreinte de session (IP/appareil)
-- revérifiée à chaque requête + RBAC pour l'Espace Admin.

-- RBAC admin : un seul rôle existait de fait (accès total). On introduit un second
-- rôle "support" (lecture seule) sans rien casser : le compte admin existant garde
-- 'super_admin' par défaut, donc exactement les mêmes droits qu'avant.
ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin', 'support'));

-- Empreinte de session : hash du User-Agent au moment du login, revérifié à chaque
-- requête authentifiée. Un cookie volé et rejoué depuis un autre navigateur/appareil
-- ne matche plus et la requête est rejetée (voir middleware/fingerprint.js).
ALTER TABLE admins   ADD COLUMN session_fingerprint TEXT;
ALTER TABLE partners ADD COLUMN session_fingerprint TEXT;
ALTER TABLE users    ADD COLUMN session_fingerprint TEXT;
ALTER TABLE creators ADD COLUMN session_fingerprint TEXT;
