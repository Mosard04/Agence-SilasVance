const crypto = require('crypto');
const db = require('../db');

// Genèse de la chaîne : hash "précédent" conventionnel pour la toute première ligne.
const CHAIN_GENESIS = '0'.repeat(64);

function computeRowHash({ prevHash, event, ip, actorType, actorId, extraHash, tsIso }) {
  return crypto.createHash('sha256')
    .update([prevHash, event, ip || '', actorType || '', actorId || '', extraHash, tsIso].join('|'))
    .digest('hex');
}

// Insère une ligne chaînée à la précédente. Appelé uniquement par sec.log() —
// jamais directement par une route (toute écriture doit passer par la journalisation,
// pas par un accès direct à la table).
async function append({ event, ip, actorType, actorId, extra }) {
  const extraJson = JSON.stringify(extra || {});
  const extraHash = crypto.createHash('sha256').update(extraJson).digest('hex');
  const ts = new Date();
  const tsIso = ts.toISOString();

  const prevRow = (await db.query('SELECT row_hash FROM audit_logs ORDER BY id DESC LIMIT 1')).rows[0];
  const prevHash = (prevRow && prevRow.row_hash) || CHAIN_GENESIS;
  const rowHash = computeRowHash({ prevHash, event, ip, actorType, actorId, extraHash, tsIso });

  await db.query(
    `INSERT INTO audit_logs (ts, event, ip, actor_type, actor_id, extra, prev_hash, row_hash, extra_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ts, event, ip || null, actorType || null, actorId || null, extraJson, prevHash, rowHash, extraHash]
  );
}

// Reparcourt toute la table dans l'ordre et revérifie chaque maillon. Signale la
// première ligne où la chaîne casse — au-delà, tout redevient "cassé" par effet
// domino, donc inutile de lister chaque ligne suivante individuellement.
// Les lignes antérieures à l'introduction de la chaîne (row_hash NULL, écrites
// avant la migration 006) sont hors périmètre — on ne peut pas chaîner
// rétroactivement un historique qui n'a jamais calculé de hash.
async function verifyChain() {
  const { rows } = await db.query(
    `SELECT id, ts, event, ip, actor_type, actor_id, prev_hash, row_hash, extra_hash
     FROM audit_logs WHERE row_hash IS NOT NULL ORDER BY id ASC`
  );
  let expectedPrev = CHAIN_GENESIS;
  for (const r of rows) {
    if (r.prev_hash !== expectedPrev) {
      return { ok: false, totalRows: rows.length, brokenAt: r.id, reason: 'prev_hash_mismatch' };
    }
    const recomputed = computeRowHash({
      prevHash: r.prev_hash, event: r.event, ip: r.ip, actorType: r.actor_type,
      actorId: r.actor_id, extraHash: r.extra_hash, tsIso: new Date(r.ts).toISOString(),
    });
    if (recomputed !== r.row_hash) {
      return { ok: false, totalRows: rows.length, brokenAt: r.id, reason: 'row_hash_mismatch' };
    }
    expectedPrev = r.row_hash;
  }
  return { ok: true, totalRows: rows.length };
}

module.exports = { append, verifyChain, CHAIN_GENESIS };
