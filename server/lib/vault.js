const crypto = require('crypto');

// Coffre-fort local (chiffrement enveloppé, type KMS) : chaque secret est chiffré
// avec AES-256-GCM sous une clé maîtresse versionnée. Faire tourner la clé
// (rotation) n'invalide pas les secrets déjà chiffrés avec une version précédente
// — ils restent lisibles jusqu'à ce qu'ils soient réécrits avec la nouvelle clé
// (voir scripts/rotate-vault-key.js).
//
// Honnêteté : ce n'est PAS un KMS cloud (AWS KMS/GCP KMS), où la clé ne quitte
// jamais un matériel dédié et l'app n'en voit jamais la valeur brute. Ici la clé
// maîtresse vit en mémoire du process Node, lue depuis une variable d'environnement
// au démarrage. C'est un vrai progrès par rapport à "tout en clair dans .env"
// (chiffrement au repos + rotation réelle), mais VAULT_KEYS reste un secret racine
// à protéger opérationnellement (jamais dans git, idéalement injecté par
// l'hébergeur plutôt que committé dans un fichier).

function loadKeys() {
  // Format : "2:<64 hex>,1:<64 hex>" — plusieurs versions séparées par virgule.
  // La version numérique la plus haute chiffre les NOUVELLES données ; toutes les
  // versions connues servent à déchiffrer les anciennes pendant une rotation.
  const raw = process.env.VAULT_KEYS || '';
  const keys = new Map();
  for (const part of raw.split(',').map(s => s.trim()).filter(Boolean)) {
    const [v, hex] = part.split(':');
    if (v && hex && hex.length === 64) keys.set(v, Buffer.from(hex, 'hex'));
  }
  return keys;
}

const KEYS = loadKeys();
const VERSIONS = [...KEYS.keys()].sort((a, b) => Number(b) - Number(a));
const CURRENT_VERSION = VERSIONS[0] || null;

function aesGcmEncrypt(key, plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

function aesGcmDecrypt(key, body) {
  const data = Buffer.from(body, 'base64');
  const iv = data.slice(0, 12), tag = data.slice(12, 28), enc = data.slice(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

const deriveLegacyKey = material => crypto.createHash('sha256').update(String(material)).digest();

// legacyMaterial : permet aux appelants déjà en place (ex: TOTP, chiffré avant
// l'introduction du coffre-fort) de continuer à fonctionner sans VAULT_KEYS —
// comportement identique à avant si le coffre-fort n'est pas configuré.
function encrypt(plaintext, { legacyMaterial } = {}) {
  if (CURRENT_VERSION) return `v${CURRENT_VERSION}:` + aesGcmEncrypt(KEYS.get(CURRENT_VERSION), plaintext);
  if (legacyMaterial) return aesGcmEncrypt(deriveLegacyKey(legacyMaterial), plaintext);
  throw new Error('VAULT_KEYS non configuré — voir server/.env.example.');
}

function decrypt(envelope, { legacyMaterial } = {}) {
  const m = /^v(\d+):(.+)$/.exec(String(envelope || ''));
  if (m) {
    const key = KEYS.get(m[1]);
    if (!key) throw new Error(`Clé de coffre-fort version ${m[1]} absente de VAULT_KEYS (rotation en cours ?).`);
    return aesGcmDecrypt(key, m[2]);
  }
  if (legacyMaterial) return aesGcmDecrypt(deriveLegacyKey(legacyMaterial), envelope);
  throw new Error('Format de coffre-fort invalide et aucune clé de repli fournie.');
}

module.exports = { encrypt, decrypt, CURRENT_VERSION, VERSIONS };
