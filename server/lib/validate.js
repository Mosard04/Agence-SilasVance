// Middleware Zod : valide/normalise req.body avant que la route n'y touche.
// Les contrôles qui dépendent de la base (email déjà pris, force réelle du mot de passe,
// limites de débit...) restent dans la route — Zod ne fait que la forme (types, bornes, regex).
function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body || {});
    if (!result.success) {
      return res.status(400).json({ error: 'validation_error', issues: result.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) });
    }
    req.body = result.data;
    next();
  };
}

module.exports = { validateBody };
