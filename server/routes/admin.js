const express = require('express');
const bcrypt = require('bcryptjs');
const path = require('path');
const db = require('../db');
const { requireAdminAuth } = require('../middleware/adminAuth');
const { videoPath } = require('./videos');
const sec = require('../middleware/security');

const router = express.Router();
router.use(sec.noStore);
router.use(requireAdminAuth); // every route below requires an admin session

const TIER_THRESHOLD = 50; // points pour passer Créateur Élite

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

/* ---------- Validation : tout ce qui vient du navigateur est converti et borné ---------- */
const str = (v, n) => String(v == null ? '' : Array.isArray(v) ? v[0] : v).trim().slice(0, n);
const mail = v => { if (typeof v !== 'string') return null; const e = str(v, 254).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; };
const idOf = v => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const money = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= (max || 1e7) ? Math.round(n * 100) / 100 : null; };
// Taux de commission : si fourni, doit être entre 0 et 100 (avant : n'importe quel nombre, même 5000 ou -20).
const rate = (v, def) => { if (v == null || v === '') return def; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null; };
const pwProblem = (pw, email) => sec.weakPassword(String(pw == null ? '' : pw), email);
// Journal d'audit : qui a fait quoi (une ligne JSON, sans mot de passe).
const audit = (req, action, extra) => sec.log('admin_action', req, Object.assign({ admin: req.admin && req.admin.aid, action }, extra || {}));

// ---- Overview ----
router.get('/overview', (req, res) => {
  const invoices = db.get('invoices').value();
  res.json({
    leads: db.get('leads').value().length,
    audits: db.get('audits').value().length,
    clients: db.get('clients').value().length,
    partners: db.get('partners').value().length,
    invoicesPaid: invoices.filter(i => i.status === 'paid').length,
    invoicesPending: invoices.filter(i => i.status !== 'paid').length,
    revenuePaid: invoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.amount, 0),
  });
});

// ---- Leads ----
router.get('/leads', (req, res) => {
  res.json(db.get('leads').value().slice().reverse());
});

// ---- Audits (Audit Boomerang submissions) ----
router.get('/audits', (req, res) => {
  res.json(db.get('audits').value().slice().reverse());
});

// ---- Clients ----
router.get('/clients', (req, res) => {
  const clients = db.get('clients').value();
  res.json(clients.map(c => {
    const user = db.get('users').find({ client_id: c.id }).value();
    const invoices = db.get('invoices').filter({ client_id: c.id }).value();
    return {
      id: c.id, name: c.name, status: c.status,
      loginEmail: user ? user.email : null,
      totalInvoiced: invoices.reduce((s, i) => s + i.amount, 0),
    };
  }));
});

router.post('/clients', (req, res) => {
  const b = req.body || {};
  const companyName = str(b.companyName, 120), contactName = str(b.contactName, 80), email = mail(b.email);
  if (!companyName || !contactName || !email || !b.password) return res.status(400).json({ error: 'missing_fields' });
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  if (db.get('users').find({ email }).value()) return res.status(409).json({ error: 'email_taken' });

  const clientId = nextId('clients');
  db.get('clients').push({ id: clientId, name: companyName, status: 'active' }).write();
  db.get('users').push({
    id: nextId('users'), email, password_hash: bcrypt.hashSync(String(b.password), 12),
    name: contactName, client_id: clientId, tokenVersion: 0,
  }).write();
  db.get('chatbot_stats').push({ client_id: clientId, handled: 0, avg_reply: '—', satisfaction: '—' }).write();

  audit(req, 'client_created', { clientId });
  res.status(201).json({ ok: true, clientId });
});

// ---- Partners ----
router.get('/partners', (req, res) => {
  const partners = db.get('partners').value();
  res.json(partners.map(p => {
    const events = db.get('commission_events').filter({ partnerId: p.id }).value();
    return { id: p.id, name: p.name, email: p.email, role: p.role, department: p.department, commissionRate: p.commissionRate, active: p.active, commissionCount: events.length };
  }));
});

router.post('/partners', (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 80), role = str(b.role, 80), email = mail(b.email);
  if (!name || !email || !b.password || !role) return res.status(400).json({ error: 'missing_fields' });
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  const commissionRate = rate(b.commissionRate, 10);
  if (commissionRate === null) return res.status(400).json({ error: 'invalid_rate', message: 'Le taux de commission doit être entre 0 et 100.' });
  if (db.get('partners').find({ email }).value()) return res.status(409).json({ error: 'email_taken' });

  const id = nextId('partners');
  db.get('partners').push({
    id, email, password_hash: bcrypt.hashSync(String(b.password), 12),
    name, role, department: str(b.department, 80), commissionRate,
    active: true, tokenVersion: 0, failedAttempts: 0, lockUntil: null,
  }).write();

  audit(req, 'partner_created', { partnerId: id, commissionRate });
  res.status(201).json({ ok: true, id });
});

// Nouveau : désactiver / réactiver un partenaire. La désactivation coupe ses sessions immédiatement.
router.post('/partners/:id/active', (req, res) => {
  const p = db.get('partners').find({ id: idOf(req.params.id) }).value();
  if (!p) return res.status(404).json({ error: 'not_found' });
  const active = (req.body || {}).active === true;
  db.get('partners').find({ id: p.id }).assign(active ? { active } : { active, tokenVersion: (p.tokenVersion || 0) + 1 }).write();
  audit(req, 'partner_active', { partnerId: p.id, active });
  res.json({ ok: true, active });
});

// Nouveau : réinitialiser le mot de passe d'un partenaire (mot de passe temporaire que tu lui transmets).
router.post('/partners/:id/password', (req, res) => {
  const p = db.get('partners').find({ id: idOf(req.params.id) }).value();
  if (!p) return res.status(404).json({ error: 'not_found' });
  const weak = pwProblem((req.body || {}).password, p.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  db.get('partners').find({ id: p.id }).assign({ password_hash: bcrypt.hashSync(String(req.body.password), 12), tokenVersion: (p.tokenVersion || 0) + 1, failedAttempts: 0, lockUntil: null }).write();
  audit(req, 'partner_password_reset', { partnerId: p.id });
  res.json({ ok: true });
});

// ---- Invoices (needed to link a commission to a real invoice) ----
router.get('/invoices', (req, res) => {
  const invoices = db.get('invoices').value();
  res.json(invoices.map(i => {
    const client = db.get('clients').find({ id: i.client_id }).value();
    return { id: i.id, code: i.code, client: client ? client.name : '—', amount: i.amount, currency: i.currency, status: i.status };
  }));
});

router.post('/commissions', (req, res) => {
  const b = req.body || {};
  const partnerId = idOf(b.partnerId), invoiceId = idOf(b.invoiceId);
  if (!partnerId || !invoiceId) return res.status(400).json({ error: 'missing_fields' });
  if (!db.get('partners').find({ id: partnerId }).value()) return res.status(404).json({ error: 'partner_not_found' });
  if (!db.get('invoices').find({ id: invoiceId }).value()) return res.status(404).json({ error: 'invoice_not_found' });
  // Avant : la même facture pouvait être liée deux fois au même partenaire → commission versée en double.
  if (db.get('commission_events').find({ partnerId, invoiceId }).value()) return res.status(409).json({ error: 'already_exists', message: 'Cette commission existe déjà pour ce partenaire et cette facture.' });

  const id = nextId('commission_events');
  db.get('commission_events').push({ id, partnerId, invoiceId, description: str(b.description, 300), payoutStatus: 'not_paid' }).write();
  audit(req, 'commission_created', { id, partnerId, invoiceId });
  res.status(201).json({ ok: true, id });
});

// All commission events across every partner, fully resolved — for the admin's own view.
router.get('/commissions', (req, res) => {
  const events = db.get('commission_events').value();
  const rows = events.map(ev => {
    const partner = db.get('partners').find({ id: ev.partnerId }).value();
    const invoice = db.get('invoices').find({ id: ev.invoiceId }).value();
    if (!partner || !invoice) return null;
    const commission = Math.round((invoice.amount * partner.commissionRate) / 100 * 100) / 100;
    let status;
    if (invoice.status !== 'paid') status = 'pending';
    else if (ev.payoutStatus === 'paid_out') status = 'paid_out';
    else status = 'due';
    return { id: ev.id, partner: partner.name, invoiceCode: invoice.code, amount: invoice.amount, currency: invoice.currency, commission, status, description: ev.description };
  }).filter(Boolean);
  res.json(rows.reverse());
});

// Mark a commission as actually paid out (after a real Wise/Payoneer/bank transfer).
router.post('/commissions/:id/mark-paid', (req, res) => {
  const ev = db.get('commission_events').find({ id: idOf(req.params.id) }).value();
  if (!ev) return res.status(404).json({ error: 'not_found' });
  if (ev.payoutStatus === 'paid_out') return res.status(409).json({ error: 'already_paid_out' });
  // Avant : on pouvait marquer « versée » une commission dont le client n'avait pas encore payé la facture.
  const invoice = db.get('invoices').find({ id: ev.invoiceId }).value();
  if (!invoice || invoice.status !== 'paid') return res.status(409).json({ error: 'invoice_not_paid', message: 'La facture du client n’est pas encore payée.' });
  db.get('commission_events').find({ id: ev.id }).assign({ payoutStatus: 'paid_out', paidOutAt: new Date().toISOString() }).write();
  audit(req, 'commission_paid_out', { id: ev.id, partnerId: ev.partnerId, invoiceId: ev.invoiceId });
  res.json({ ok: true });
});

// ---- Live counter-band stats ----
router.get('/stats', (req, res) => {
  res.json(db.get('stats').find({ id: 1 }).value() || { hoursDestroyed: 0, revenueGenerated: 0, errorsAvoided: 0 });
});

router.post('/stats', (req, res) => {
  const b = req.body || {};
  const n = v => { const x = Number(v); return Number.isFinite(x) && x >= 0 && x <= 1e9 ? x : 0; }; // ce compteur est PUBLIC sur le site
  db.get('stats').find({ id: 1 }).assign({
    hoursDestroyed: n(b.hoursDestroyed), revenueGenerated: n(b.revenueGenerated), errorsAvoided: n(b.errorsAvoided),
    month: new Date().toISOString().slice(0, 7),
  }).write();
  audit(req, 'stats_updated');
  res.json({ ok: true });
});

// ---- Video submission queue (SOP M3 / Assistant Monteur Vidéo IA) ----
router.get('/videos', (req, res) => {
  res.json(db.get('videos').value().slice().reverse());
});

const ALLOWED_VIDEO_STATUSES = ['submitted', 'in_review', 'approved', 'published', 'rejected'];
router.post('/videos/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_VIDEO_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const v = db.get('videos').find({ id: idOf(req.params.id) }).value();
  if (!v) return res.status(404).json({ error: 'not_found' });
  db.get('videos').find({ id: v.id }).assign({ status }).write();
  audit(req, 'video_status', { id: v.id, status });
  res.json({ ok: true });
});

// Un fichier envoyé par un partenaire est une donnée NON FIABLE : on ne l'affiche jamais comme une page.
const VIDEO_MIME = { mp4: 'video/mp4', mov: 'video/quicktime', avi: 'video/x-msvideo', webm: 'video/webm' };
router.get('/videos/:id/file', (req, res) => {
  const v = db.get('videos').find({ id: idOf(req.params.id) }).value();
  if (!v) return res.status(404).send('Vidéo introuvable.');
  const filePath = videoPath(v.filename); // refuse tout chemin hors du dossier d'envoi
  if (!filePath) return res.status(404).send('Fichier introuvable sur le disque.');
  const ext = path.extname(filePath).slice(1).toLowerCase();
  res.set({
    'Content-Type': VIDEO_MIME[ext] || 'application/octet-stream', // jamais déduit d'un nom choisi par l'utilisateur
    'Content-Disposition': `attachment; filename="video-${v.id}.${VIDEO_MIME[ext] ? ext : 'bin'}"`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'", // même ouvert directement, le fichier ne peut rien exécuter
  });
  res.sendFile(filePath, { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) res.status(404).send('Fichier introuvable sur le disque.');
  });
});

// ---- Creator/Influencer applications (Hub) ----
router.get('/creator-applications', (req, res) => {
  res.json(db.get('creator_applications').value().slice().reverse());
});

router.post('/creator-applications/:id/approve', (req, res) => {
  const app = db.get('creator_applications').find({ id: idOf(req.params.id) }).value();
  if (!app) return res.status(404).json({ error: 'not_found' });
  if (app.status !== 'en_attente') return res.status(409).json({ error: 'already_processed' });

  const b = req.body || {};
  const email = mail(app.email);
  if (!email) return res.status(400).json({ error: 'invalid_application_email' });
  const weak = pwProblem(b.password, email);
  if (!b.password || weak) return res.status(400).json({ error: 'weak_password', message: weak || undefined });
  const commissionRate = rate(b.commissionRate, 70); // 70% par défaut, conforme à la règle Influence
  const depositAmount = b.depositAmount == null || b.depositAmount === '' ? 500 : money(b.depositAmount, 100000);
  if (commissionRate === null) return res.status(400).json({ error: 'invalid_rate', message: 'Le taux de commission doit être entre 0 et 100.' });
  if (depositAmount === null) return res.status(400).json({ error: 'invalid_amount' });
  if (db.get('partners').find({ email }).value()) return res.status(409).json({ error: 'email_taken' });

  const id = nextId('partners');
  db.get('partners').push({
    id, email, password_hash: bcrypt.hashSync(String(b.password), 12),
    name: `${str(app.firstName, 60)} ${str(app.lastName, 60)}`.trim(),
    role: 'Créateur / Influenceur', department: '', commissionRate,
    active: true, tokenVersion: 0, failedAttempts: 0, lockUntil: null,
    // Champs spécifiques créateur
    type: 'creator', niche: app.niche, instagram: app.instagram, tiktok: app.tiktok, followers: app.followers,
    points: 0, tier: 'Créateur Validé', verified: true, publicOptIn: app.publicOptIn === true,
    // Caution remboursable — jamais des frais non remboursables. Statut mis à jour
    // manuellement par l'admin une fois le paiement réel reçu/rendu (voir vue Créateurs).
    depositAmount, depositStatus: 'en_attente', // en_attente | recue | remboursee
  }).write();

  db.get('creator_applications').find({ id: app.id }).assign({ status: 'approuve' }).write();

  // Bonus de parrainage : +15 points au créateur qui a recommandé ce nouveau membre,
  // uniquement si le parrain existe déjà et est bien un créateur actif.
  // "referredBy" vient d'un formulaire PUBLIC : on refuse l'auto-parrainage.
  let referralBonus = null;
  const referredBy = mail(app.referredBy);
  if (referredBy && referredBy !== email) {
    const referrer = db.get('partners').find({ email: referredBy, type: 'creator' }).value();
    if (referrer && referrer.active) {
      const newPoints = (referrer.points || 0) + 15;
      const tier = newPoints >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
      db.get('partners').find({ id: referrer.id }).assign({ points: newPoints, tier }).write();
      referralBonus = { referrerId: referrer.id, referrerName: referrer.name, newPoints };
    }
  }

  audit(req, 'creator_approved', { applicationId: app.id, partnerId: id, commissionRate, depositAmount });
  res.status(201).json({ ok: true, partnerId: id, referralBonus });
});

// Mise à jour manuelle du statut de la caution (encaissée / remboursée) — même logique
// honnête que les commissions : ça reflète un vrai virement fait hors-ligne, ça n'en déclenche pas un.
const DEPOSIT_FLOW = { en_attente: ['recue'], recue: ['remboursee'], remboursee: [] }; // un remboursement suppose une caution reçue
router.post('/creators/:id/deposit-status', (req, res) => {
  const { status } = req.body || {};
  if (!['en_attente', 'recue', 'remboursee'].includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const partner = db.get('partners').find({ id: idOf(req.params.id), type: 'creator' }).value();
  if (!partner) return res.status(404).json({ error: 'not_found' });
  if (!(DEPOSIT_FLOW[partner.depositStatus || 'en_attente'] || []).includes(status)) {
    return res.status(409).json({ error: 'invalid_transition', message: `Passage impossible de « ${partner.depositStatus} » à « ${status} ».` });
  }
  db.get('partners').find({ id: partner.id }).assign({ depositStatus: status }).write();
  audit(req, 'deposit_status', { partnerId: partner.id, from: partner.depositStatus, to: status });
  res.json({ ok: true });
});

router.post('/creator-applications/:id/reject', (req, res) => {
  const app = db.get('creator_applications').find({ id: idOf(req.params.id) }).value();
  if (!app) return res.status(404).json({ error: 'not_found' });
  // Avant : on pouvait « refuser » une candidature déjà approuvée, en laissant le compte partenaire actif.
  if (app.status !== 'en_attente') return res.status(409).json({ error: 'already_processed' });
  db.get('creator_applications').find({ id: app.id }).assign({ status: 'refuse' }).write();
  audit(req, 'creator_rejected', { applicationId: app.id });
  res.json({ ok: true });
});

// ---- Missions (UGC / Influence) ----

function recomputeTier(partnerId) {
  const partner = db.get('partners').find({ id: partnerId }).value();
  if (!partner || partner.type !== 'creator') return;
  const tier = (partner.points || 0) >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
  db.get('partners').find({ id: partnerId }).assign({ tier }).write();
}

router.get('/missions', (req, res) => {
  const missions = db.get('missions').value();
  const rows = missions.map(m => {
    const creator = db.get('partners').find({ id: m.creatorId }).value();
    return { ...m, creatorName: creator ? creator.name : '—' };
  });
  res.json(rows.reverse());
});

router.post('/missions', (req, res) => {
  const b = req.body || {};
  const creatorId = idOf(b.creatorId), client = str(b.client, 200), agreedAmount = money(b.agreedAmount);
  if (!creatorId || !client || !b.type || b.agreedAmount == null || b.agreedAmount === '') return res.status(400).json({ error: 'missing_fields' });
  if (!['UGC', 'Influence'].includes(b.type)) return res.status(400).json({ error: 'invalid_type' });
  if (agreedAmount === null) return res.status(400).json({ error: 'invalid_amount', message: 'Montant invalide (nombre positif).' }); // avant : NaN, négatif ou infini acceptés
  if (!db.get('partners').find({ id: creatorId }).value()) return res.status(404).json({ error: 'creator_not_found' });

  const id = nextId('missions');
  db.get('missions').push({
    id, creatorId, client, type: b.type, description: str(b.description, 500), agreedAmount,
    status: 'assignee', // assignee | livre | valide | paye
    deliverableUrl: '', created_at: new Date().toISOString(),
  }).write();

  audit(req, 'mission_created', { id, creatorId, agreedAmount });
  res.status(201).json({ ok: true, id });
});

const ALLOWED_MISSION_STATUSES = ['assignee', 'livre', 'valide', 'paye'];
// Le circuit va dans un seul sens (on peut renvoyer une livraison au créateur). Pas de saut direct vers « payée ».
const MISSION_FLOW = { assignee: ['livre'], livre: ['valide', 'assignee'], valide: ['paye'], paye: [] };
router.post('/missions/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_MISSION_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const mission = db.get('missions').find({ id: idOf(req.params.id) }).value();
  if (!mission) return res.status(404).json({ error: 'not_found' });
  if (!(MISSION_FLOW[mission.status] || []).includes(status)) {
    return res.status(409).json({ error: 'invalid_transition', message: `Passage impossible de « ${mission.status} » à « ${status} ».` });
  }

  const alreadyAwarded = mission.pointsAwarded === true || ['valide', 'paye'].includes(mission.status);
  db.get('missions').find({ id: mission.id }).assign({ status }).write();

  // +10 points UNE seule fois par mission (avant : valide → livre → valide redonnait 10 points à chaque aller-retour).
  if (status === 'valide' && !alreadyAwarded) {
    const creator = db.get('partners').find({ id: mission.creatorId }).value();
    if (creator) {
      db.get('partners').find({ id: creator.id }).assign({ points: (creator.points || 0) + 10 }).write();
      db.get('missions').find({ id: mission.id }).assign({ pointsAwarded: true }).write();
      recomputeTier(creator.id);
    }
  }

  audit(req, 'mission_status', { id: mission.id, from: mission.status, to: status });
  res.json({ ok: true });
});

module.exports = router;