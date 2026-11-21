// Argon2id pour les nouveaux mots de passe ; bcrypt accepté en lecture pour les comptes
// migrés depuis empire.json, avec bascule automatique vers Argon2id à la prochaine connexion réussie.
const argon2 = require('argon2');
const bcrypt = require('bcryptjs');

const ARGON2_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

function hash(password) {
  return argon2.hash(String(password), ARGON2_OPTS);
}

async function verify(hashValue, password, algo) {
  if (algo === 'argon2') return argon2.verify(hashValue, String(password));
  return bcrypt.compareSync(String(password), hashValue); // algo === 'bcrypt' (comptes pas encore bascules)
}

module.exports = { hash, verify };
