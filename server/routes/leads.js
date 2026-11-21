const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const sec = require('../middleware/security');

const router = express.Router();

const MAX_PER_HOUR = +process.env.LEADS_MAX_PER_HOUR || 200; // plafond GLOBAL : protège le fichier de données contre une inondation
const MAX_PER_EMAIL_DAY = 3;                                  // un même e-mail ne peut pas remplir ta boîte

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

// Seuls les textes sont acceptés (un tableau ou un objet est ignoré), sans caractères de contrôle, et BORNÉS.
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g;
const text = (v, n) => (typeof v === 'string' ? v.replace(CTRL, '').trim().slice(0, n) : '');
const line = (v, n) => text(v, n).replace(/[\r\n\t]+/g, ' ');

// Public endpoint — a prospect filling the contact form is not authenticated yet.
router.post('/', (req, res) => {
  const b = req.body || {};

  // Piège à robots : un champ caché "website" que seuls les robots remplissent.
  // TODO-MANUEL : ajoute dans le formulaire de contact.html  <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
  // et envoie sa valeur avec le reste. Sans ce champ dans le formulaire, ce piège est simplement inactif.
  if (typeof b.website === 'string' && b.website.trim()) return res.status(201).json({ ok: true }); // faux succès : le robot ne sait pas qu'il est repéré

  const name = line(b.name, 100), email = line(b.email, 254).toLowerCase(), message = text(b.message, 2000);
  if (!name || !email || !message) return res.status(400).json({ error: 'missing_fields' });
  // La longueur est bornée AVANT l'expression régulière (l'ancienne version pouvait bloquer le serveur plusieurs
  // secondes avec un texte de 100 Ko), et l'expression elle-même ne peut plus s'emballer.
  if (!/^[^\s@]{1,64}@[^\s@.]{1,190}(\.[^\s@.]{1,63}){1,5}$/.test(email)) return res.status(400).json({ error: 'invalid_email' });

  const leads = db.get('leads');
  const since = t => Date.now() - t;
  const recent = leads.filter(l => since(Date.parse(l.created_at)) < 3600e3).size().value();
  if (recent >= MAX_PER_HOUR) {
    sec.log('leads_flood_guard', req, { recent });
    return res.status(429).json({ error: 'too_many_requests' });
  }
  const sameEmail = leads.filter(l => String(l.email).toLowerCase() === email && since(Date.parse(l.created_at)) < 864e5).value();
  // Doublon exact (double clic) ou trop de messages du même e-mail : on répond « ok » sans rien stocker.
  if (sameEmail.length >= MAX_PER_EMAIL_DAY || sameEmail.some(l => l.message === message)) return res.status(201).json({ ok: true });

  const lead = {
    id: nextId('leads'),
    name,
    email,
    company: line(b.company, 200),
    branch: ['marketing', 'automation', 'both'].includes(b.branch) ? b.branch : 'both',
    message,
    status: 'new',
    // Empreinte (non réversible) de l'adresse IP : permet de repérer un spammeur répété sans conserver l'IP elle-même.
    ipHash: crypto.createHmac('sha256', process.env.JWT_SECRET || 'zile').update(String(req.ip)).digest('hex').slice(0, 16),
    created_at: new Date().toISOString(),
  };

  leads.push(lead).write();
  res.status(201).json({ ok: true });
});

// Public, aggregate-only count — used for honest social proof on the site.
// Never exposes names, emails, or messages.
router.get('/count', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300'); // inutile de recalculer à chaque visite
  res.json({ count: db.get('leads').value().length });
});

module.exports = router;