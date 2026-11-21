const express = require('express');
const bcrypt = require('bcryptjs');
const path = require('path');
const db = require('../db');
const { requireAdminAuth } = require('../middleware/adminAuth');

const router = express.Router();
router.use(requireAdminAuth); // every route below requires an admin session

const TIER_THRESHOLD = 50; // points pour passer Créateur Élite

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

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
  const { companyName, contactName, email, password } = req.body || {};
  if (!companyName || !contactName || !email || !password) {
    return res.status(400).json({ error: 'missing_fields' });
  }
  if (password.length < 8) return res.status(400).json({ error: 'weak_password' });
  if (db.get('users').find({ email: email.toLowerCase().trim() }).value()) {
    return res.status(409).json({ error: 'email_taken' });
  }

  const clientId = nextId('clients');
  db.get('clients').push({ id: clientId, name: companyName, status: 'active' }).write();
  db.get('users').push({
    id: nextId('users'),
    email: email.toLowerCase().trim(),
    password_hash: bcrypt.hashSync(password, 10),
    name: contactName,
    client_id: clientId,
  }).write();
  db.get('chatbot_stats').push({ client_id: clientId, handled: 0, avg_reply: '—', satisfaction: '—' }).write();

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
  const { name, email, password, role, department, commissionRate } = req.body || {};
  if (!name || !email || !password || !role) return res.status(400).json({ error: 'missing_fields' });
  if (password.length < 8) return res.status(400).json({ error: 'weak_password' });
  if (db.get('partners').find({ email: email.toLowerCase().trim() }).value()) {
    return res.status(409).json({ error: 'email_taken' });
  }

  const id = nextId('partners');
  db.get('partners').push({
    id,
    email: email.toLowerCase().trim(),
    password_hash: bcrypt.hashSync(password, 10),
    name, role,
    department: department || '',
    commissionRate: Number(commissionRate) || 10,
    active: true,
    failedAttempts: 0,
    lockUntil: null,
  }).write();

  res.status(201).json({ ok: true, id });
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
  const { partnerId, invoiceId, description } = req.body || {};
  if (!partnerId || !invoiceId) return res.status(400).json({ error: 'missing_fields' });
  if (!db.get('partners').find({ id: Number(partnerId) }).value()) return res.status(404).json({ error: 'partner_not_found' });
  if (!db.get('invoices').find({ id: Number(invoiceId) }).value()) return res.status(404).json({ error: 'invoice_not_found' });

  const id = nextId('commission_events');
  db.get('commission_events').push({
    id, partnerId: Number(partnerId), invoiceId: Number(invoiceId),
    description: description || '', payoutStatus: 'not_paid',
  }).write();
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
  const ev = db.get('commission_events').find({ id: Number(req.params.id) }).value();
  if (!ev) return res.status(404).json({ error: 'not_found' });
  db.get('commission_events').find({ id: ev.id }).assign({ payoutStatus: 'paid_out' }).write();
  res.json({ ok: true });
});

// ---- Live counter-band stats ----
router.get('/stats', (req, res) => {
  res.json(db.get('stats').find({ id: 1 }).value() || { hoursDestroyed: 0, revenueGenerated: 0, errorsAvoided: 0 });
});

router.post('/stats', (req, res) => {
  const { hoursDestroyed, revenueGenerated, errorsAvoided } = req.body || {};
  db.get('stats').find({ id: 1 }).assign({
    hoursDestroyed: Number(hoursDestroyed) || 0,
    revenueGenerated: Number(revenueGenerated) || 0,
    errorsAvoided: Number(errorsAvoided) || 0,
    month: new Date().toISOString().slice(0, 7),
  }).write();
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
  const v = db.get('videos').find({ id: Number(req.params.id) }).value();
  if (!v) return res.status(404).json({ error: 'not_found' });
  db.get('videos').find({ id: v.id }).assign({ status }).write();
  res.json({ ok: true });
});

router.get('/videos/:id/file', (req, res) => {
  const v = db.get('videos').find({ id: Number(req.params.id) }).value();
  if (!v) return res.status(404).send('Vidéo introuvable.');
  const filePath = path.join(__dirname, '..', 'uploads', 'videos', v.filename);
  res.sendFile(filePath, (err) => {
    if (err) res.status(404).send('Fichier introuvable sur le disque.');
  });
});

// ---- Creator/Influencer applications (Hub) ----
router.get('/creator-applications', (req, res) => {
  res.json(db.get('creator_applications').value().slice().reverse());
});

router.post('/creator-applications/:id/approve', (req, res) => {
  const app = db.get('creator_applications').find({ id: Number(req.params.id) }).value();
  if (!app) return res.status(404).json({ error: 'not_found' });
  if (app.status !== 'en_attente') return res.status(409).json({ error: 'already_processed' });

  const { password, commissionRate, depositAmount } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'weak_password' });
  if (db.get('partners').find({ email: app.email }).value()) {
    return res.status(409).json({ error: 'email_taken' });
  }

  const id = nextId('partners');
  db.get('partners').push({
    id,
    email: app.email,
    password_hash: bcrypt.hashSync(password, 10),
    name: `${app.firstName} ${app.lastName}`,
    role: 'Créateur / Influenceur',
    department: '',
    commissionRate: Number(commissionRate) || 70, // 70% par défaut, conforme à la règle Influence
    active: true,
    failedAttempts: 0,
    lockUntil: null,
    // Champs spécifiques créateur
    type: 'creator',
    niche: app.niche,
    instagram: app.instagram,
    tiktok: app.tiktok,
    followers: app.followers,
    points: 0,
    tier: 'Créateur Validé',
    verified: true,
    publicOptIn: app.publicOptIn === true,
    // Caution remboursable — jamais des frais non remboursables. Statut mis à jour
    // manuellement par l'admin une fois le paiement réel reçu/rendu (voir vue Créateurs).
    depositAmount: Number(depositAmount) || 500,
    depositStatus: 'en_attente', // en_attente | recue | remboursee
  }).write();

  db.get('creator_applications').find({ id: app.id }).assign({ status: 'approuve' }).write();

  // Bonus de parrainage : +15 points au créateur qui a recommandé ce nouveau membre,
  // uniquement si le parrain existe déjà et est bien un créateur actif.
  let referralBonus = null;
  if (app.referredBy) {
    const referrer = db.get('partners').find({ email: app.referredBy, type: 'creator' }).value();
    if (referrer) {
      const newPoints = (referrer.points || 0) + 15;
      const tier = newPoints >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
      db.get('partners').find({ id: referrer.id }).assign({ points: newPoints, tier }).write();
      referralBonus = { referrerId: referrer.id, referrerName: referrer.name, newPoints };
    }
  }

  res.status(201).json({ ok: true, partnerId: id, referralBonus });
});

// Mise à jour manuelle du statut de la caution (encaissée / remboursée) — même logique
// honnête que les commissions : ça reflète un vrai virement fait hors-ligne, ça n'en déclenche pas un.
router.post('/creators/:id/deposit-status', (req, res) => {
  const { status } = req.body || {};
  if (!['en_attente', 'recue', 'remboursee'].includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const partner = db.get('partners').find({ id: Number(req.params.id), type: 'creator' }).value();
  if (!partner) return res.status(404).json({ error: 'not_found' });
  db.get('partners').find({ id: partner.id }).assign({ depositStatus: status }).write();
  res.json({ ok: true });
});

router.post('/creator-applications/:id/reject', (req, res) => {
  const app = db.get('creator_applications').find({ id: Number(req.params.id) }).value();
  if (!app) return res.status(404).json({ error: 'not_found' });
  db.get('creator_applications').find({ id: app.id }).assign({ status: 'refuse' }).write();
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
  const { creatorId, client, type, description, agreedAmount } = req.body || {};
  if (!creatorId || !client || !type || !agreedAmount) return res.status(400).json({ error: 'missing_fields' });
  if (!['UGC', 'Influence'].includes(type)) return res.status(400).json({ error: 'invalid_type' });
  if (!db.get('partners').find({ id: Number(creatorId) }).value()) return res.status(404).json({ error: 'creator_not_found' });

  const id = nextId('missions');
  db.get('missions').push({
    id,
    creatorId: Number(creatorId),
    client: String(client).slice(0, 200),
    type,
    description: String(description || '').slice(0, 500),
    agreedAmount: Number(agreedAmount),
    status: 'assignee', // assignee | livre | valide | paye
    deliverableUrl: '',
    created_at: new Date().toISOString(),
  }).write();

  res.status(201).json({ ok: true, id });
});

const ALLOWED_MISSION_STATUSES = ['assignee', 'livre', 'valide', 'paye'];
router.post('/missions/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_MISSION_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const mission = db.get('missions').find({ id: Number(req.params.id) }).value();
  if (!mission) return res.status(404).json({ error: 'not_found' });

  const wasValidated = mission.status === 'valide' || mission.status === 'paye';
  db.get('missions').find({ id: mission.id }).assign({ status }).write();

  // +10 points la première fois qu'une mission passe à "validée" — jamais deux fois pour la même mission.
  if (status === 'valide' && !wasValidated) {
    const creator = db.get('partners').find({ id: mission.creatorId }).value();
    if (creator) {
      db.get('partners').find({ id: creator.id }).assign({ points: (creator.points || 0) + 10 }).write();
      recomputeTier(creator.id);
    }
  }

  res.json({ ok: true });
});

module.exports = router;
