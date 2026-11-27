// Cache partagé — bascule automatique selon l'environnement :
//   - REDIS_URL absent (ton PC aujourd'hui)  -> cache en mémoire, par processus.
//   - REDIS_URL présent (cloud, demain)      -> Redis réel, partagé entre tous
//     les workers (cluster.js) et toutes les machines derrière le load balancer.
// Le reste du code (routes, rate limiters) appelle get/set/del sans jamais savoir
// lequel des deux tourne — rien à changer au moment du passage au cloud, juste
// ajouter REDIS_URL dans l'environnement.

const REDIS_URL = process.env.REDIS_URL;
let redisClient = null;

if (REDIS_URL) {
  const Redis = require('ioredis');
  redisClient = new Redis(REDIS_URL, { maxRetriesPerRequest: 2 });
  redisClient.on('error', (err) => console.error('  ⚠️  Redis — erreur de connexion :', err.message));
  redisClient.on('connect', () => console.log('  ✅ Cache Redis connecté — partagé entre workers/serveurs.'));
} else {
  console.log('  ℹ️  REDIS_URL non défini — cache en mémoire locale (par processus). Ajoute REDIS_URL en cloud pour un cache partagé.');
}

// Fallback mémoire, même interface que Redis (get/set avec TTL).
const memoryStore = new Map();

async function get(key) {
  if (redisClient) {
    const raw = await redisClient.get(key).catch(() => null);
    return raw ? JSON.parse(raw) : null;
  }
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return entry.value;
}

async function set(key, value, ttlSeconds) {
  if (redisClient) {
    await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => {});
    return;
  }
  memoryStore.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

async function del(key) {
  if (redisClient) {
    await redisClient.del(key).catch(() => {});
    return;
  }
  memoryStore.delete(key);
}

// Store pour express-rate-limit : Redis (partagé, correct en cluster/multi-serveurs)
// si dispo, sinon undefined — express-rate-limit retombe alors sur son MemoryStore
// par défaut (par processus, comme aujourd'hui). Un prefix distinct par limiteur
// est obligatoire : sans ça, deux limiteurs différents partageraient les mêmes
// compteurs Redis pour une même IP et se corrompraient l'un l'autre.
function makeRateLimitStore(prefix) {
  if (!redisClient) return undefined;
  const { RedisStore } = require('rate-limit-redis');
  return new RedisStore({ sendCommand: (...args) => redisClient.call(...args), prefix });
}

module.exports = { get, set, del, makeRateLimitStore, redisClient };
