// Coffre documentaire client (voir migrations/034_client_documents.sql) — un
// client peut déposer/récupérer des fichiers liés à son dossier (contrats
// signés, assets, exports...), et voir ceux que l'agence lui a envoyés depuis
// l'admin. Même discipline de sécurité que la vidéothèque partenaire
// (routes/videos.js) : nom de fichier aléatoire sur disque, type réel vérifié
// par ses octets, jamais confiance dans ce que le navigateur déclare.
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');
const sec = require('../middleware/security');
const { ALLOWED_DOCS, sniffDoc, DOC_MIME_BY_EXT } = require('../lib/documentTypes');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'documents');
fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o750 });

const MAX_MB = +process.env.MAX_DOCUMENT_MB || 25;
const CLIENT_QUOTA = (+process.env.CLIENT_DOCUMENT_QUOTA_MB || 500) * 1024 * 1024;
const MAX_PER_HOUR = +process.env.MAX_DOCUMENT_UPLOADS_PER_HOUR || 20;

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.part'),
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1, fields: 5, fieldSize: 2 * 1024, parts: 8 },
  fileFilter: (req, file, cb) => (ALLOWED_DOCS[file.mimetype] ? cb(null, true) : cb(new Error('invalid_file_type'))),
});

const hits = new Map();
function rateOk(clientId) {
  const t = Date.now(), arr = (hits.get(clientId) || []).filter(x => t - x < 3600e3);
  if (arr.length >= MAX_PER_HOUR) { hits.set(clientId, arr); return false; }
  arr.push(t); hits.set(clientId, arr); return true;
}
const str = (v, n) => String(Array.isArray(v) ? v[0] : (v == null ? '' : v)).trim().slice(0, n);
const sanitizeName = (name) => path.basename(String(name)).replace(/[\u0000-\u001f<>"\\/]/g, '_').slice(0, 150);

async function usedBytes(clientId) {
  const mine = (await db.query('SELECT size FROM client_documents WHERE client_id = $1', [clientId])).rows;
  return mine.reduce((s, d) => s + (Number(d.size) || 0), 0);
}

// Facturation a l'usage (quota fin par client) - le seul quota reellement
// applique aujourd'hui dans ce projet (ai_budgets/ai_spend_log n'ont encore
// aucune donnee par client, voir migrations/015_ai_budget.sql). Expose ici
// pour que l'Espace Client affiche une vraie barre de progression.
router.get('/quota', requireAuth, ah(async (req, res) => {
  const used = await usedBytes(req.user.clientId);
  res.json({ usedBytes: used, quotaBytes: CLIENT_QUOTA, percentUsed: Math.round((used / CLIENT_QUOTA) * 1000) / 10 });
}));

router.post('/', requireAuth, ah(async (req, res) => {
  const clientId = req.user.clientId;
  const used = await usedBytes(clientId);
  if (used + (+req.headers['content-length'] || 0) > CLIENT_QUOTA) {
    return res.status(413).json({ error: 'quota_exceeded', message: 'Quota de stockage atteint — contacte-nous pour l’augmenter.' });
  }
  if (!rateOk(clientId)) {
    sec.log('document_rate_limited', req, { clientId });
    return res.status(429).json({ error: 'too_many_uploads' });
  }

  upload.single('file')(req, res, async (err) => {
    const tmp = req.file && req.file.path;
    const fail = (code, message) => { if (tmp) fs.unlink(tmp, () => {}); return res.status(400).json({ error: code, message }); };
    if (err) return fail('upload_failed', `Fichier invalide ou trop volumineux (${MAX_MB}MB max).`);
    if (!req.file) return fail('no_file', 'Aucun fichier reçu.');

    const expected = ALLOWED_DOCS[req.file.mimetype];
    const ext = sniffDoc(tmp, expected);
    if (!ext) { sec.log('document_rejected_content', req, { clientId, declared: req.file.mimetype }); return fail('invalid_file_type', 'Le contenu du fichier ne correspond pas à un type autorisé.'); }

    const filename = crypto.randomUUID() + '.' + ext;
    try { fs.renameSync(tmp, path.join(UPLOAD_DIR, filename)); } catch (e) { return fail('server_error', 'Erreur serveur, réessaie.'); }

    const client = (await db.query('SELECT name FROM clients WHERE id = $1', [clientId])).rows[0];
    const { rows } = await db.query(
      `INSERT INTO client_documents (client_id, uploaded_by, uploader_label, filename, original_name, ext, size, description)
       VALUES ($1,'client',$2,$3,$4,$5,$6,$7) RETURNING id`,
      [clientId, client ? client.name : '', filename, sanitizeName(req.file.originalname), ext, req.file.size, str(req.body.description, 300)]
    );
    res.status(201).json({ ok: true, id: rows[0].id });
  });
}));

router.get('/', requireAuth, ah(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, uploaded_by, uploader_label, original_name, ext, size, description, created_at FROM client_documents WHERE client_id = $1 ORDER BY created_at DESC',
    [req.user.clientId]
  );
  res.json(rows);
}));

// Un fichier envoyé par n'importe qui est une donnée NON FIABLE à servir — jamais
// affiché comme une page, toujours forcé en téléchargement (même principe que
// routes/admin.js GET /videos/:id/file).
router.get('/:id/download', requireAuth, ah(async (req, res) => {
  const doc = (await db.query('SELECT * FROM client_documents WHERE id = $1 AND client_id = $2', [Number(req.params.id), req.user.clientId])).rows[0];
  if (!doc) return res.status(404).send('Document introuvable.');
  const filePath = path.join(UPLOAD_DIR, doc.filename);
  if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) return res.status(404).send('Fichier introuvable sur le disque.');
  res.set({
    'Content-Type': DOC_MIME_BY_EXT[doc.ext] || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${doc.ext === 'bin' ? `document-${doc.id}.bin` : `document-${doc.id}.${doc.ext}`}"`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  res.sendFile(filePath, { dotfiles: 'deny' });
}));

module.exports = router;
