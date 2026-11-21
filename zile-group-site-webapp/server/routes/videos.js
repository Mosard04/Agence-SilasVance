const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const { requirePartnerAuth } = require('../middleware/partnerAuth');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'videos');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(-150);
    cb(null, `${Date.now()}-${safe}`);
  },
});

const ALLOWED_TYPES = ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm'];
const upload = multer({
  storage,
  limits: { fileSize: 300 * 1024 * 1024 }, // 300MB — assez pour un rush court, pas illimité
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('invalid_file_type'));
  },
});

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

// A partner (video editor, content creator...) submits a raw video for review.
router.post('/', requirePartnerAuth, (req, res) => {
  upload.single('video')(req, res, (err) => {
    if (err) return res.status(400).json({ error: 'upload_failed', message: 'Fichier invalide ou trop volumineux (300MB max, formats vidéo uniquement).' });
    if (!req.file) return res.status(400).json({ error: 'no_file' });

    const partner = db.get('partners').find({ id: req.partner.pid }).value();
    const id = nextId('videos');
    db.get('videos').push({
      id,
      partnerId: partner.id,
      partnerName: partner.name,
      client: (req.body.client || '').slice(0, 200),
      description: (req.body.description || '').slice(0, 500),
      platform: req.body.platform || 'non précisé',
      filename: req.file.filename,
      originalName: req.file.originalname,
      status: 'submitted', // submitted -> in_review -> approved -> published (or rejected)
      createdAt: new Date().toISOString(),
    }).write();

    res.status(201).json({ ok: true, id });
  });
});

// A partner sees only their own submissions and current status.
router.get('/', requirePartnerAuth, (req, res) => {
  const rows = db.get('videos').filter({ partnerId: req.partner.pid }).value().slice().reverse();
  res.json(rows.map(v => ({
    id: v.id, client: v.client, description: v.description, platform: v.platform,
    originalName: v.originalName, status: v.status, createdAt: v.createdAt,
  })));
});

module.exports = router;
