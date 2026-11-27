const db = require('../db');
const vault = require('./vault');

// Stockage générique de secrets chiffrés au repos (table vault_secrets). À utiliser
// pour tout secret opérationnel ADDITIONNEL (pas DATABASE_URL/JWT_SECRET/VAULT_KEYS,
// qui doivent amorcer l'accès au coffre-fort lui-même, donc rester en .env).
async function get(name) {
  const { rows } = await db.query('SELECT ciphertext FROM vault_secrets WHERE name = $1', [name]);
  if (!rows[0]) return null;
  return vault.decrypt(rows[0].ciphertext);
}

async function set(name, plaintext) {
  const ciphertext = vault.encrypt(plaintext);
  await db.query(
    `INSERT INTO vault_secrets (name, ciphertext, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (name) DO UPDATE SET ciphertext = EXCLUDED.ciphertext, updated_at = now()`,
    [name, ciphertext]
  );
}

async function remove(name) {
  await db.query('DELETE FROM vault_secrets WHERE name = $1', [name]);
}

module.exports = { get, set, remove };
