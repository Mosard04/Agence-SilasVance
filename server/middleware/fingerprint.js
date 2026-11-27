const crypto = require('crypto');

// Zero-trust : un JWT valide (signature + token_version) prouve qu'on connaît le
// secret, mais pas qu'on est toujours le même navigateur qui s'est connecté — un
// cookie httpOnly volé (XSS, poste partagé, log qui fuite) peut être rejoué
// n'importe où. On revérifie donc à CHAQUE requête une empreinte légère.
//
// Empreinte = hash du User-Agent, pas de l'IP brute : l'IP change légitimement en
// mobilité (wifi -> 4G, VPN...), ça casserait des sessions saines. Le User-Agent
// est stable pour un même navigateur pendant toute une session — un changement
// signale presque toujours "autre appareil", pas "même personne ailleurs".
// L'IP est quand même journalisée (jamais utilisée pour bloquer) pour l'enquête.
function computeFingerprint(req) {
  const ua = req.headers['user-agent'] || '';
  return crypto.createHash('sha256').update(ua).digest('hex').slice(0, 32);
}

// table : nom de la table SQL ('admins' | 'partners' | 'users' | 'creators')
// id : identifiant de la ligne ; storedFingerprint : valeur actuelle en base
// Retourne { ok: true } si la requête peut continuer (et met à jour la base au
// besoin), ou { ok: false } si l'empreinte ne correspond pas.
async function checkFingerprint({ db, sec, table, id, storedFingerprint, req, event }) {
  const current = computeFingerprint(req);
  if (!storedFingerprint) {
    // Pas encore d'empreinte enregistrée (compte créé avant cette fonctionnalité,
    // ou premier passage après la migration) — on l'enregistre sans bloquer.
    await db.query(`UPDATE ${table} SET session_fingerprint = $2 WHERE id = $1`, [id, current]);
    return { ok: true };
  }
  if (storedFingerprint !== current) {
    sec.log(`${event}_fingerprint_mismatch`, req, { id, ip: req.ip });
    return { ok: false };
  }
  return { ok: true };
}

module.exports = { computeFingerprint, checkFingerprint };
