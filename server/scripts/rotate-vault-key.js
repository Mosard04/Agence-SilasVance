// Rotation de la clé du coffre-fort : génère une nouvelle version de clé, réchiffre
// tout ce qui est chiffré sous une ancienne version (vault_secrets + secrets TOTP
// des admins), puis écrit lui-même la nouvelle valeur de VAULT_KEYS dans .env —
// la clé ne transite jamais par une commande shell ni un copier-coller manuel.
//
// Usage : node scripts/rotate-vault-key.js
// Pré-requis : VAULT_KEYS déjà configuré avec au moins une clé (voir .env.example
// pour générer la toute première). Redémarre le serveur après coup, vérifie que
// tout fonctionne, PUIS seulement retire l'ancienne version avec --prune.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const vault = require('../lib/vault');

const ENV_PATH = path.join(__dirname, '..', '.env');

function writeEnvKey(newLine) {
  const content = fs.readFileSync(ENV_PATH, 'utf8');
  const updated = /^VAULT_KEYS=.*$/m.test(content)
    ? content.replace(/^VAULT_KEYS=.*$/m, newLine)
    : content.replace(/\n?$/, `\n${newLine}\n`);
  fs.writeFileSync(ENV_PATH, updated);
}

async function main() {
  if (!vault.CURRENT_VERSION) {
    console.error('VAULT_KEYS n\'est pas configuré — rien à faire tourner. Voir server/.env.example.');
    process.exit(1);
  }

  const newVersion = String(Number(vault.CURRENT_VERSION) + 1);
  const newKeyHex = crypto.randomBytes(32).toString('hex');
  console.log(`Nouvelle clé générée : version ${newVersion}`);

  // Déchiffrement avec les clés déjà chargées par vault.js (toutes les versions
  // connues de VAULT_KEYS) ; réchiffrement avec la nouvelle clé générée ci-dessus.
  const newKeyMaterial = Buffer.from(newKeyHex, 'hex');

  function reencrypt(ciphertext) {
    const plaintext = vault.decrypt(ciphertext);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', newKeyMaterial, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v${newVersion}:` + Buffer.concat([iv, tag, enc]).toString('base64');
  }

  let count = 0;

  const secrets = (await db.query('SELECT name, ciphertext FROM vault_secrets')).rows;
  for (const s of secrets) {
    await db.query('UPDATE vault_secrets SET ciphertext = $2 WHERE name = $1', [s.name, reencrypt(s.ciphertext)]);
    count++;
  }

  const admins = (await db.query('SELECT id, totp_secret_enc, totp_pending_enc FROM admins WHERE totp_secret_enc IS NOT NULL OR totp_pending_enc IS NOT NULL')).rows;
  for (const a of admins) {
    const secretEnc = a.totp_secret_enc ? reencrypt(a.totp_secret_enc) : null;
    const pendingEnc = a.totp_pending_enc ? reencrypt(a.totp_pending_enc) : null;
    await db.query('UPDATE admins SET totp_secret_enc = $2, totp_pending_enc = $3 WHERE id = $1', [a.id, secretEnc, pendingEnc]);
    count++;
  }

  writeEnvKey(`VAULT_KEYS=${newVersion}:${newKeyHex},${process.env.VAULT_KEYS}`);

  console.log(`${count} secret(s) réchiffré(s) sous la version ${newVersion}.`);
  console.log(`server/.env mis à jour (VAULT_KEYS contient maintenant les versions ${newVersion} et ${vault.VERSIONS.join(', ')}).`);
  console.log('');
  console.log('Redémarre le serveur, vérifie que tout fonctionne, PUIS seulement retire');
  console.log(`l'ancienne version (${vault.VERSIONS.join(', ')}) de VAULT_KEYS à la main.`);

  process.exit(0);
}

main().catch(err => { console.error(err); process.exit(1); });
