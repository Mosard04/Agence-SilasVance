// Authentification + isolation multi-tenant pour les routes Mastra (/api/rag/*,
// /api/agents/*) — voir migrations/020_mastra_multitenant.sql pour pourquoi ce
// concept d'agence n'existe QUE pour ce sous-système, pas pour le reste du projet.
//
// Clé API par agence (en-tête X-Agency-Key), jamais stockée en clair — seul son
// hash SHA-256 est comparé, même principe que l'empreinte IP ailleurs dans ce projet.
// Le client ciblé (en-tête X-Client-Id) doit appartenir à CETTE agence — vérifié en
// base, pas seulement déduit de la clé, pour qu'un bug de frontend ne puisse pas
// faire passer clientId=42 d'une autre agence.
const crypto = require('crypto');
const db = require('../db');

function hashKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey)).digest('hex');
}

async function requireAgencyAuth(req, res, next) {
  const rawKey = req.headers['x-agency-key'];
  if (!rawKey) return res.status(401).json({ error: 'agency_key_missing' });

  const { rows } = await db.query('SELECT id, name FROM agencies WHERE api_key_hash = $1', [hashKey(rawKey)]);
  const agency = rows[0];
  if (!agency) return res.status(401).json({ error: 'agency_key_invalid' });

  req.agencyId = agency.id;
  req.agencyName = agency.name;

  // Fire-and-forget : sert à repérer en admin une clé jamais utilisée ou morte
  // depuis longtemps (candidate à révocation) — ne doit jamais ralentir ni faire
  // échouer la requête si l'update échoue.
  db.query('UPDATE agencies SET last_used_at = now() WHERE id = $1', [agency.id]).catch(() => {});

  // Client optionnel : certaines routes (ingestion d'un document partagé à toute
  // l'agence) n'en ont pas besoin — seulement validé s'il est fourni.
  const clientIdHeader = req.headers['x-client-id'];
  if (clientIdHeader) {
    const clientId = Number(clientIdHeader);
    if (!Number.isInteger(clientId) || clientId <= 0) return res.status(400).json({ error: 'invalid_client_id' });
    const client = (await db.query('SELECT id FROM clients WHERE id = $1 AND agency_id = $2', [clientId, agency.id])).rows[0];
    if (!client) return res.status(403).json({ error: 'client_not_in_agency' });
    req.clientId = clientId;
  } else {
    req.clientId = null;
  }

  next();
}

module.exports = { requireAgencyAuth, hashKey };
