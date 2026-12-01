-- Coffre documentaire client — échange de fichiers entre l'agence et le client
-- (contrats signés, livrables, assets fournis par le client...). Même principe
-- de sécurité que la vidéothèque partenaire (migrations videos) : nom de
-- fichier aléatoire sur disque, jamais le nom envoyé par l'utilisateur, type
-- réel vérifié par ses octets (pas par l'extension ou le Content-Type déclaré).
CREATE TABLE client_documents (
  id              SERIAL PRIMARY KEY,
  client_id       INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  uploaded_by     TEXT NOT NULL CHECK (uploaded_by IN ('admin', 'client')),
  uploader_label  TEXT NOT NULL DEFAULT '',
  filename        TEXT NOT NULL,        -- nom aléatoire réel sur le disque
  original_name   TEXT NOT NULL,        -- nom affiché, assaini (jamais utilisé pour retrouver le fichier)
  ext             TEXT NOT NULL,
  size            INTEGER NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_client_documents_client ON client_documents(client_id, created_at DESC);
