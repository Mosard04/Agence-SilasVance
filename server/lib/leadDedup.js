// Dédoublonnage automatique des leads : trouve le lead "canonique" (le premier)
// pour un email donné, tous sources et toutes dates confondues — pas seulement la
// fenêtre de 24h du garde-fou anti-spam de routes/leads.js, qui reste inchangé et
// sert un but différent (éviter qu'un bot inonde la base de messages identiques,
// pas rattacher un vrai prospect qui revient des semaines plus tard).
async function findCanonicalLeadId(db, email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  const { rows } = await db.query(
    'SELECT id FROM leads WHERE email = $1 AND duplicate_of_id IS NULL ORDER BY created_at ASC LIMIT 1',
    [normalized]
  );
  return rows[0] ? rows[0].id : null;
}

module.exports = { findCanonicalLeadId };
