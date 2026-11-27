const crypto = require('crypto');

const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = '', out = '';
  for (const byte of buf) bits += byte.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += BASE32_ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  const rem = bits.length % 5;
  if (rem) out += BASE32_ALPHABET[parseInt(bits.slice(-rem).padEnd(5, '0'), 2)];
  return out;
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of clean) bits += BASE32_ALPHABET.indexOf(ch).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function newSecret() {
  return base32Encode(crypto.randomBytes(20)); // 160 bits — standard TOTP (compatible Google/Microsoft Authenticator)
}

function hotp(secretBuf, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuf).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % (10 ** DIGITS);
  return String(code).padStart(DIGITS, '0');
}

// `lastStep` empêche de rejouer deux fois le même code (anti-replay) ; tolère ±1 pas pour le décalage d'horloge.
function verify(secret, code, lastStep) {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!secret || !cleanCode) return null;
  const secretBuf = base32Decode(secret);
  const currentStep = Math.floor(Date.now() / 1000 / STEP_SECONDS);
  for (let drift = -1; drift <= 1; drift++) {
    const step = currentStep + drift;
    if (step <= (lastStep || 0)) continue;
    if (hotp(secretBuf, step) === cleanCode) return step;
  }
  return null;
}

function otpauth(email, secret) {
  const label = encodeURIComponent(`Zile Group:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Zile Group')}&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

// Le secret TOTP n'est jamais stocké en clair en base — chiffré avec AES-256-GCM
// via le coffre-fort (server/lib/vault.js). Si VAULT_KEYS est configuré, le secret
// est chiffré sous une clé versionnée et rotatable. Sinon, repli automatique sur
// l'ancien comportement (clé dérivée de "material", généralement JWT_SECRET) —
// aucune rupture pour les comptes qui ont activé la 2FA avant le coffre-fort.
const vault = require('../lib/vault');
function encrypt(secret, material) {
  return vault.encrypt(secret, { legacyMaterial: material });
}
function decrypt(encStr, material) {
  return vault.decrypt(encStr, { legacyMaterial: material });
}

function sha(code) {
  return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

// Codes de secours à usage unique : seul le hash est stocké, jamais le code en clair.
function newRecoveryCodes(n) {
  const plain = [], hashes = [];
  for (let i = 0; i < n; i++) {
    const code = crypto.randomBytes(5).toString('hex');
    plain.push(code);
    hashes.push(sha(code));
  }
  return { plain, hashes };
}

module.exports = { newSecret, verify, otpauth, encrypt, decrypt, sha, newRecoveryCodes };
