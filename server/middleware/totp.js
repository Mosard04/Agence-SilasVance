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

function deriveKey(material) {
  return crypto.createHash('sha256').update(String(material)).digest();
}

// Le secret TOTP n'est jamais stocké en clair en base — chiffré avec JWT_SECRET (AES-256-GCM).
function encrypt(secret, material) {
  const key = deriveKey(material);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

function decrypt(encStr, material) {
  const key = deriveKey(material);
  const data = Buffer.from(encStr, 'base64');
  const iv = data.slice(0, 12), tag = data.slice(12, 28), enc = data.slice(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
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
