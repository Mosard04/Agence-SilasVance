// RBAC admin : 'super_admin' (tous les droits) ou 'support' (lecture seule).
// À poser APRÈS requireAdminAuth — se fie à req.admin.role, qui est relu en base
// à chaque requête (jamais mis en cache dans le JWT, pour qu'un changement de
// rôle prenne effet immédiatement, pas seulement à la prochaine connexion).
function requireRole(...allowed) {
  return (req, res, next) => {
    if (!req.admin || !allowed.includes(req.admin.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Ton rôle ne permet pas cette action.' });
    }
    next();
  };
}

module.exports = { requireRole };
