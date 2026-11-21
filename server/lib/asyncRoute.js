// Express 4 ne rattrape pas les rejets de promesse dans un handler async : ce wrapper
// les transmet à next(err), qui tombe sur le middleware d'erreur générique de server.js.
module.exports = fn => (req, res, next) => fn(req, res, next).catch(next);
