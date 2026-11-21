const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requirePartnerAuth } = require('../middleware/partnerAuth');
const sec = require('../middleware/security');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'videos');
fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o750 });

// Réglages (modifiables dans server/.env, sinon valeurs par défaut)
const MAX_MB = +process.env.MAX_VIDEO_MB || 300;                                   // taille max d'une vidéo
const PARTNER_QUOTA = (+process.env.PARTNER_QUOTA_MB || 3000) * 1024 * 1024;       // espace total par partenaire
const MAX_PER_HOUR = +process.env.MAX_UPLOADS_PER_HOUR || 10;                      // envois par heure et par partenaire
const MAX_OPEN = +process.env.MAX_OPEN_VIDEOS || 30;                               // vidéos en attente de revue
const PLATFORMS = ['instagram', 'tiktok', 'facebook', 'youtube', 'autre'];
const ALLOWED_TYPES = ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm'];

// Le fichier arrive sous un nom aléatoire SANS rapport avec ce que l'utilisateur envoie.
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.part'),
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1, fields: 10, fieldSize: 10 * 1024, parts: 12 },
  fileFilter: (req, file, cb) => (ALLOWED_TYPES.includes(file.mimetype) ? cb(null, true) : cb(new Error('invalid_file_type'))),
});

// Le type annoncé par le navigateur est falsifiable : on lit les premiers octets du fichier.
function sniff(file) {
  const fd = fs.openSync(file, 'r'), b = Buffer.alloc(12);
  const n = fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  if (n < 12) return null;
  if (b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 12) === 'qt  ' ? 'mov' : 'mp4';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'AVI ') return 'avi';
  if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'webm';
  return null;
}

// Limite d'envois par heure (en mémoire : suffisant pour une instance unique).
const hits = new Map();
function rateOk(pid) {
  const t = Date.now(), arr = (hits.get(pid) || []).filter(x => t - x < 3600e3);
  if (arr.length >= MAX_PER_HOUR) { hits.set(pid, arr); return false; }
  arr.push(t); hits.set(pid, arr); return true;
}
const str = (v, n) => String(Array.isArray(v) ? v[0] : (v == null ? '' : v)).trim().slice(0, n); // toujours du texte, jamais un tableau/objet

// A partner (video editor, content creator...) submits a raw video for review.
router.post('/', requirePartnerAuth, ah(async (req, res) => {
  const partner = (await db.query('SELECT * FROM partners WHERE id = $1', [req.partner.pid])).rows[0];
  if (!partner || !partner.active) return res.status(403).json({ error: 'forbidden' });

  // Contrôles AVANT de recevoir le fichier : on ne gaspille ni bande passante ni disque.
  const mine = (await db.query('SELECT status, size FROM videos WHERE partner_id = $1', [partner.id])).rows;
  const used = mine.reduce((s, v) => s + (Number(v.size) || 0), 0);
  const open = mine.filter(v => ['submitted', 'in_review'].includes(v.status)).length;
  if (open >= MAX_OPEN || used + (+req.headers['content-length'] || 0) > PARTNER_QUOTA) {
    return res.status(413).json({ error: 'quota_exceeded', message: 'Quota atteint : attends la revue de tes vidéos en cours ou contacte-nous.' });
  }
  if (!rateOk(partner.id)) {
    sec.log('video_rate_limited', req, { id: partner.id });
    return res.status(429).json({ error: 'too_many_uploads', message: 'Trop d’envois récents. Réessaie dans une heure.' });
  }

  upload.single('video')(req, res, async (err) => {
    const tmp = req.file && req.file.path;
    const fail = msg => { if (tmp) fs.unlink(tmp, () => {}); return res.status(400).json({ error: 'upload_failed', message: msg }); };
    if (err) return fail(`Fichier invalide ou trop volumineux (${MAX_MB}MB max, formats vidéo uniquement).`);
    if (!req.file) return res.status(400).json({ error: 'no_file' });

    const ext = sniff(tmp);
    if (!ext) { sec.log('video_rejected_content', req, { id: partner.id, declared: req.file.mimetype }); return fail('Le contenu n’est pas une vidéo reconnue (MP4, MOV, AVI ou WebM).'); }

    const filename = crypto.randomUUID() + '.' + ext; // extension déduite du CONTENU, jamais du nom envoyé
    try { fs.renameSync(tmp, path.join(UPLOAD_DIR, filename)); } catch (e) { return fail('Erreur serveur, réessaie.'); }

    const platform = str(req.body.platform, 20).toLowerCase();
    try {
      const { rows } = await db.query(
        `INSERT INTO videos (partner_id, partner_name, client, description, platform, filename, original_name, size, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'submitted') RETURNING id`,
        [
          partner.id, partner.name, str(req.body.client, 200), str(req.body.description, 500),
          PLATFORMS.includes(platform) ? platform : 'non précisé', filename,
          path.basename(String(req.file.originalname)).replace(new RegExp('[\u0000-\u001f<>"\\/]', 'g'), '_').slice(0, 150),
          req.file.size,
        ]
      );
      res.status(201).json({ ok: true, id: rows[0].id });
    } catch (e) {
      return fail('Erreur serveur, réessaie.');
    }
  });
}));

// A partner sees only their own submissions and current status.
router.get('/', requirePartnerAuth, ah(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, client, description, platform, original_name, status, created_at FROM videos WHERE partner_id = $1 ORDER BY created_at DESC',
    [req.partner.pid]
  );
  res.json(rows.map(v => ({
    id: v.id, client: v.client, description: v.description, platform: v.platform,
    originalName: v.original_name, status: v.status, createdAt: v.created_at,
  })));
}));

// À utiliser dans la route admin GET /videos/:id/file : n'accepte qu'un nom de fichier simple situé
// DANS le dossier d'envoi (aucun "..", aucun chemin), et renvoie null sinon.
router.videoPath = function (name) {
  const base = path.basename(String(name || ''));
  if (base !== name || base.startsWith('.') || !/^[A-Za-z0-9._-]+$/.test(base)) return null;
  const p = path.join(UPLOAD_DIR, base);
  return p.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(p) ? p : null;
};

module.exports = router;
