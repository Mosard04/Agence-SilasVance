const express = require('express');
const path = require('path');
const db = require('../db');
const password = require('../lib/password');
const ah = require('../lib/asyncRoute');
const { requireAdminAuth } = require('../middleware/adminAuth');
const { videoPath } = require('./videos');
const sec = require('../middleware/security');

const router = express.Router();
router.use(sec.noStore);
router.use(requireAdminAuth); // every route below requires an admin session

const TIER_THRESHOLD = 50; // points pour passer Créateur Élite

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
router.get('/overview', ah(async (req, res) => {
  const [leads, audits, clients, partners, invoices] = await Promise.all([
    db.query('SELECT count(*) FROM leads'),
    db.query('SELECT count(*) FROM audits'),
    db.query('SELECT count(*) FROM clients'),
    db.query('SELECT count(*) FROM partners'),
    db.query('SELECT status, amount FROM invoices'),
  ]);
  const inv = invoices.rows;
  res.json({
    leads: +leads.rows[0].count,
    audits: +audits.rows[0].count,
    clients: +clients.rows[0].count,
    partners: +partners.rows[0].count,
    invoicesPaid: inv.filter(i => i.status === 'paid').length,
    invoicesPending: inv.filter(i => i.status !== 'paid').length,
    revenuePaid: inv.filter(i => i.status === 'paid').reduce((s, i) => s + Number(i.amount), 0),
  });
}));

// ---- Leads ----
router.get('/leads', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM leads ORDER BY created_at DESC')).rows);
}));

// ---- Audits (Audit Boomerang submissions) ----
router.get('/audits', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM audits ORDER BY created_at DESC')).rows);
}));

// ---- Clients ----
router.get('/clients', ah(async (req, res) => {
  const clients = (await db.query('SELECT * FROM clients')).rows;
  const rows = await Promise.all(clients.map(async c => {
    const user = (await db.query('SELECT email FROM users WHERE client_id = $1', [c.id])).rows[0];
    const invoices = (await db.query('SELECT amount FROM invoices WHERE client_id = $1', [c.id])).rows;
    return {
      id: c.id, name: c.name, status: c.status,
      loginEmail: user ? user.email : null,
      totalInvoiced: invoices.reduce((s, i) => s + Number(i.amount), 0),
    };
  }));
  res.json(rows);
}));

router.post('/clients', ah(async (req, res) => {
  const b = req.body || {};
  const companyName = str(b.companyName, 120), contactName = str(b.contactName, 80), email = mail(b.email);
  if (!companyName || !contactName || !email || !b.password) return res.status(400).json({ error: 'missing_fields' });
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  if ((await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0]) return res.status(409).json({ error: 'email_taken' });

  const clientId = await db.run(async client => {
    const { rows } = await client.query('INSERT INTO clients (name, status) VALUES ($1, $2) RETURNING id', [companyName, 'active']);
    const id = rows[0].id;
    await client.query(
      'INSERT INTO users (email, password_hash, password_algo, name, client_id, token_version) VALUES ($1,$2,$3,$4,$5,0)',
      [email, await password.hash(b.password), 'argon2', contactName, id]
    );
    await client.query("INSERT INTO chatbot_stats (client_id, handled, avg_reply, satisfaction) VALUES ($1,0,'—','—')", [id]);
    return id;
  });

  audit(req, 'client_created', { clientId });
  res.status(201).json({ ok: true, clientId });
}));

// ---- Partners ----
router.get('/partners', ah(async (req, res) => {
  const partners = (await db.query('SELECT * FROM partners')).rows;
  const rows = await Promise.all(partners.map(async p => {
    const events = (await db.query('SELECT id FROM commission_events WHERE partner_id = $1', [p.id])).rows;
    return { id: p.id, name: p.name, email: p.email, role: p.role, department: p.department, commissionRate: Number(p.commission_rate), active: p.active, commissionCount: events.length };
  }));
  res.json(rows);
}));

router.post('/partners', ah(async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 80), role = str(b.role, 80), email = mail(b.email);
  if (!name || !email || !b.password || !role) return res.status(400).json({ error: 'missing_fields' });
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  const commissionRate = rate(b.commissionRate, 10);
  if (commissionRate === null) return res.status(400).json({ error: 'invalid_rate', message: 'Le taux de commission doit être entre 0 et 100.' });
  if ((await db.query('SELECT id FROM partners WHERE email = $1', [email])).rows[0]) return res.status(409).json({ error: 'email_taken' });

  const { rows } = await db.query(
    `INSERT INTO partners (email, password_hash, password_algo, name, role, department, commission_rate, active, token_version)
     VALUES ($1,$2,'argon2',$3,$4,$5,$6,true,0) RETURNING id`,
    [email, await password.hash(b.password), name, role, str(b.department, 80), commissionRate]
  );
  const id = rows[0].id;

  audit(req, 'partner_created', { partnerId: id, commissionRate });
  res.status(201).json({ ok: true, id });
}));

// Désactiver / réactiver un partenaire. La désactivation coupe ses sessions immédiatement.
router.post('/partners/:id/active', ah(async (req, res) => {
  const p = (await db.query('SELECT * FROM partners WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!p) return res.status(404).json({ error: 'not_found' });
  const active = (req.body || {}).active === true;
  if (active) await db.query('UPDATE partners SET active = true WHERE id = $1', [p.id]);
  else await db.query('UPDATE partners SET active = false, token_version = token_version + 1 WHERE id = $1', [p.id]);
  audit(req, 'partner_active', { partnerId: p.id, active });
  res.json({ ok: true, active });
}));

// Réinitialiser le mot de passe d'un partenaire (mot de passe temporaire que tu lui transmets).
router.post('/partners/:id/password', ah(async (req, res) => {
  const p = (await db.query('SELECT * FROM partners WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!p) return res.status(404).json({ error: 'not_found' });
  const weak = pwProblem((req.body || {}).password, p.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  await db.query(
    'UPDATE partners SET password_hash = $2, password_algo = $3, token_version = token_version + 1, failed_attempts = 0, lock_until = NULL WHERE id = $1',
    [p.id, await password.hash(req.body.password), 'argon2']
  );
  audit(req, 'partner_password_reset', { partnerId: p.id });
  res.json({ ok: true });
}));

// ---- Invoices (needed to link a commission to a real invoice) ----
router.get('/invoices', ah(async (req, res) => {
  const invoices = (await db.query('SELECT * FROM invoices')).rows;
  const rows = await Promise.all(invoices.map(async i => {
    const client = (await db.query('SELECT name FROM clients WHERE id = $1', [i.client_id])).rows[0];
    return { id: i.id, code: i.code, client: client ? client.name : '—', amount: Number(i.amount), currency: i.currency, status: i.status };
  }));
  res.json(rows);
}));

router.post('/commissions', ah(async (req, res) => {
  const b = req.body || {};
  const partnerId = idOf(b.partnerId), invoiceId = idOf(b.invoiceId);
  if (!partnerId || !invoiceId) return res.status(400).json({ error: 'missing_fields' });
  if (!(await db.query('SELECT id FROM partners WHERE id = $1', [partnerId])).rows[0]) return res.status(404).json({ error: 'partner_not_found' });
  if (!(await db.query('SELECT id FROM invoices WHERE id = $1', [invoiceId])).rows[0]) return res.status(404).json({ error: 'invoice_not_found' });
  // Avant : la même facture pouvait être liée deux fois au même partenaire → commission versée en double.
  if ((await db.query('SELECT id FROM commission_events WHERE partner_id = $1 AND invoice_id = $2', [partnerId, invoiceId])).rows[0]) {
    return res.status(409).json({ error: 'already_exists', message: 'Cette commission existe déjà pour ce partenaire et cette facture.' });
  }

  const { rows } = await db.query(
    "INSERT INTO commission_events (partner_id, invoice_id, description, payout_status) VALUES ($1,$2,$3,'not_paid') RETURNING id",
    [partnerId, invoiceId, str(b.description, 300)]
  );
  const id = rows[0].id;
  audit(req, 'commission_created', { id, partnerId, invoiceId });
  res.status(201).json({ ok: true, id });
}));

// All commission events across every partner, fully resolved — for the admin's own view.
router.get('/commissions', ah(async (req, res) => {
  const events = (await db.query('SELECT * FROM commission_events ORDER BY id DESC')).rows;
  const rows = (await Promise.all(events.map(async ev => {
    const partner = (await db.query('SELECT * FROM partners WHERE id = $1', [ev.partner_id])).rows[0];
    const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1', [ev.invoice_id])).rows[0];
    if (!partner || !invoice) return null;
    const commission = Math.round((Number(invoice.amount) * Number(partner.commission_rate)) / 100 * 100) / 100;
    let status;
    if (invoice.status !== 'paid') status = 'pending';
    else if (ev.payout_status === 'paid_out') status = 'paid_out';
    else status = 'due';
    return { id: ev.id, partner: partner.name, invoiceCode: invoice.code, amount: Number(invoice.amount), currency: invoice.currency, commission, status, description: ev.description };
  }))).filter(Boolean);
  res.json(rows);
}));

// Mark a commission as actually paid out (after a real Wise/Payoneer/bank transfer).
router.post('/commissions/:id/mark-paid', ah(async (req, res) => {
  const ev = (await db.query('SELECT * FROM commission_events WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!ev) return res.status(404).json({ error: 'not_found' });
  if (ev.payout_status === 'paid_out') return res.status(409).json({ error: 'already_paid_out' });
  // Avant : on pouvait marquer « versée » une commission dont le client n'avait pas encore payé la facture.
  const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1', [ev.invoice_id])).rows[0];
  if (!invoice || invoice.status !== 'paid') return res.status(409).json({ error: 'invoice_not_paid', message: 'La facture du client n’est pas encore payée.' });
  await db.query("UPDATE commission_events SET payout_status = 'paid_out', paid_out_at = now() WHERE id = $1", [ev.id]);
  audit(req, 'commission_paid_out', { id: ev.id, partnerId: ev.partner_id, invoiceId: ev.invoice_id });
  res.json({ ok: true });
}));

// ---- Live counter-band stats ----
router.get('/stats', ah(async (req, res) => {
  const row = (await db.query('SELECT * FROM stats WHERE id = 1')).rows[0];
  res.json(row
    ? { hoursDestroyed: Number(row.hours_destroyed), revenueGenerated: Number(row.revenue_generated), errorsAvoided: Number(row.errors_avoided) }
    : { hoursDestroyed: 0, revenueGenerated: 0, errorsAvoided: 0 });
}));

router.post('/stats', ah(async (req, res) => {
  const b = req.body || {};
  const n = v => { const x = Number(v); return Number.isFinite(x) && x >= 0 && x <= 1e9 ? x : 0; }; // ce compteur est PUBLIC sur le site
  await db.query(
    `INSERT INTO stats (id, hours_destroyed, revenue_generated, errors_avoided, month) VALUES (1,$1,$2,$3,$4)
     ON CONFLICT (id) DO UPDATE SET hours_destroyed = EXCLUDED.hours_destroyed,
       revenue_generated = EXCLUDED.revenue_generated, errors_avoided = EXCLUDED.errors_avoided, month = EXCLUDED.month`,
    [n(b.hoursDestroyed), n(b.revenueGenerated), n(b.errorsAvoided), new Date().toISOString().slice(0, 7)]
  );
  audit(req, 'stats_updated');
  res.json({ ok: true });
}));

// ---- Video submission queue (SOP M3 / Assistant Monteur Vidéo IA) ----
router.get('/videos', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM videos ORDER BY created_at DESC')).rows);
}));

const ALLOWED_VIDEO_STATUSES = ['submitted', 'in_review', 'approved', 'published', 'rejected'];
router.post('/videos/:id/status', ah(async (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_VIDEO_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const v = (await db.query('SELECT id FROM videos WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!v) return res.status(404).json({ error: 'not_found' });
  await db.query('UPDATE videos SET status = $2 WHERE id = $1', [v.id, status]);
  audit(req, 'video_status', { id: v.id, status });
  res.json({ ok: true });
}));

// Un fichier envoyé par un partenaire est une donnée NON FIABLE : on ne l'affiche jamais comme une page.
const VIDEO_MIME = { mp4: 'video/mp4', mov: 'video/quicktime', avi: 'video/x-msvideo', webm: 'video/webm' };
router.get('/videos/:id/file', ah(async (req, res) => {
  const v = (await db.query('SELECT * FROM videos WHERE id = $1', [idOf(req.params.id)])).rows[0];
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
}));

// ---- Agent Neuro-Closer : conversations de qualification ----
router.get('/neuro-closer', ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM neuro_closer_sessions ORDER BY updated_at DESC LIMIT 200');
  res.json(rows);
}));

router.get('/neuro-closer/:id', ah(async (req, res) => {
  const sid = idOf(req.params.id);
  if (!sid) return res.status(400).json({ error: 'invalid_id' });
  const session = (await db.query('SELECT * FROM neuro_closer_sessions WHERE id = $1', [sid])).rows[0];
  if (!session) return res.status(404).json({ error: 'not_found' });
  const messages = (await db.query('SELECT role, content, created_at FROM neuro_closer_messages WHERE session_id = $1 ORDER BY id', [sid])).rows;
  res.json({ session, messages });
}));

// ---- Creator/Influencer applications (Hub) ----
router.get('/creator-applications', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM creator_applications ORDER BY created_at DESC')).rows);
}));

router.post('/creator-applications/:id/approve', ah(async (req, res) => {
  const app = (await db.query('SELECT * FROM creator_applications WHERE id = $1', [idOf(req.params.id)])).rows[0];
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
  if ((await db.query('SELECT id FROM partners WHERE email = $1', [email])).rows[0]) return res.status(409).json({ error: 'email_taken' });

  const passwordHash = await password.hash(b.password);
  const result = await db.run(async client => {
    const { rows } = await client.query(
      `INSERT INTO partners (email, password_hash, password_algo, name, role, department, commission_rate, active, token_version,
                              type, niche, instagram, tiktok, followers, points, tier, verified, public_opt_in, deposit_amount, deposit_status)
       VALUES ($1,$2,'argon2',$3,'Créateur / Influenceur','',$4,true,0,
               'creator',$5,$6,$7,$8,0,'Créateur Validé',true,$9,$10,'en_attente') RETURNING id`,
      [email, passwordHash, `${str(app.first_name, 60)} ${str(app.last_name, 60)}`.trim(), commissionRate,
       app.niche, app.instagram, app.tiktok, app.followers, app.public_opt_in === true, depositAmount]
    );
    const id = rows[0].id;
    await client.query("UPDATE creator_applications SET status = 'approuve' WHERE id = $1", [app.id]);

    // Bonus de parrainage : +15 points au créateur qui a recommandé ce nouveau membre,
    // uniquement si le parrain existe déjà et est bien un créateur actif.
    // "referred_by" vient d'un formulaire PUBLIC : on refuse l'auto-parrainage.
    let referralBonus = null;
    const referredBy = mail(app.referred_by);
    if (referredBy && referredBy !== email) {
      const referrer = (await client.query("SELECT * FROM partners WHERE email = $1 AND type = 'creator'", [referredBy])).rows[0];
      if (referrer && referrer.active) {
        const newPoints = (referrer.points || 0) + 15;
        const tier = newPoints >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
        await client.query('UPDATE partners SET points = $2, tier = $3 WHERE id = $1', [referrer.id, newPoints, tier]);
        referralBonus = { referrerId: referrer.id, referrerName: referrer.name, newPoints };
      }
    }
    return { id, referralBonus };
  });

  audit(req, 'creator_approved', { applicationId: app.id, partnerId: result.id, commissionRate, depositAmount });
  res.status(201).json({ ok: true, partnerId: result.id, referralBonus: result.referralBonus });
}));

// Mise à jour manuelle du statut de la caution (encaissée / remboursée) — même logique
// honnête que les commissions : ça reflète un vrai virement fait hors-ligne, ça n'en déclenche pas un.
const DEPOSIT_FLOW = { en_attente: ['recue'], recue: ['remboursee'], remboursee: [] }; // un remboursement suppose une caution reçue
router.post('/creators/:id/deposit-status', ah(async (req, res) => {
  const { status } = req.body || {};
  if (!['en_attente', 'recue', 'remboursee'].includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const partner = (await db.query("SELECT * FROM partners WHERE id = $1 AND type = 'creator'", [idOf(req.params.id)])).rows[0];
  if (!partner) return res.status(404).json({ error: 'not_found' });
  if (!(DEPOSIT_FLOW[partner.deposit_status || 'en_attente'] || []).includes(status)) {
    return res.status(409).json({ error: 'invalid_transition', message: `Passage impossible de « ${partner.deposit_status} » à « ${status} ».` });
  }
  await db.query('UPDATE partners SET deposit_status = $2 WHERE id = $1', [partner.id, status]);
  audit(req, 'deposit_status', { partnerId: partner.id, from: partner.deposit_status, to: status });
  res.json({ ok: true });
}));

router.post('/creator-applications/:id/reject', ah(async (req, res) => {
  const app = (await db.query('SELECT * FROM creator_applications WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!app) return res.status(404).json({ error: 'not_found' });
  // Avant : on pouvait « refuser » une candidature déjà approuvée, en laissant le compte partenaire actif.
  if (app.status !== 'en_attente') return res.status(409).json({ error: 'already_processed' });
  await db.query("UPDATE creator_applications SET status = 'refuse' WHERE id = $1", [app.id]);
  audit(req, 'creator_rejected', { applicationId: app.id });
  res.json({ ok: true });
}));

// ---- Missions (UGC / Influence) ----

async function recomputeTier(client, partnerId) {
  const partner = (await client.query('SELECT * FROM partners WHERE id = $1', [partnerId])).rows[0];
  if (!partner || partner.type !== 'creator') return;
  const tier = (partner.points || 0) >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
  await client.query('UPDATE partners SET tier = $2 WHERE id = $1', [partnerId, tier]);
}

router.get('/missions', ah(async (req, res) => {
  const missions = (await db.query('SELECT * FROM missions ORDER BY created_at DESC')).rows;
  const rows = await Promise.all(missions.map(async m => {
    const creator = (await db.query('SELECT name FROM partners WHERE id = $1', [m.creator_id])).rows[0];
    return { ...m, creatorName: creator ? creator.name : '—' };
  }));
  res.json(rows);
}));

router.post('/missions', ah(async (req, res) => {
  const b = req.body || {};
  const creatorId = idOf(b.creatorId), client = str(b.client, 200), agreedAmount = money(b.agreedAmount);
  if (!creatorId || !client || !b.type || b.agreedAmount == null || b.agreedAmount === '') return res.status(400).json({ error: 'missing_fields' });
  if (!['UGC', 'Influence'].includes(b.type)) return res.status(400).json({ error: 'invalid_type' });
  if (agreedAmount === null) return res.status(400).json({ error: 'invalid_amount', message: 'Montant invalide (nombre positif).' }); // avant : NaN, négatif ou infini acceptés
  if (!(await db.query('SELECT id FROM partners WHERE id = $1', [creatorId])).rows[0]) return res.status(404).json({ error: 'creator_not_found' });

  const { rows } = await db.query(
    `INSERT INTO missions (creator_id, client, type, description, agreed_amount, status, deliverable_url)
     VALUES ($1,$2,$3,$4,$5,'assignee','') RETURNING id`,
    [creatorId, client, b.type, str(b.description, 500), agreedAmount]
  );
  const id = rows[0].id;
  audit(req, 'mission_created', { id, creatorId, agreedAmount });
  res.status(201).json({ ok: true, id });
}));

const ALLOWED_MISSION_STATUSES = ['assignee', 'livre', 'valide', 'paye'];
// Le circuit va dans un seul sens (on peut renvoyer une livraison au créateur). Pas de saut direct vers « payée ».
const MISSION_FLOW = { assignee: ['livre'], livre: ['valide', 'assignee'], valide: ['paye'], paye: [] };
router.post('/missions/:id/status', ah(async (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_MISSION_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const mission = (await db.query('SELECT * FROM missions WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!mission) return res.status(404).json({ error: 'not_found' });
  if (!(MISSION_FLOW[mission.status] || []).includes(status)) {
    return res.status(409).json({ error: 'invalid_transition', message: `Passage impossible de « ${mission.status} » à « ${status} ».` });
  }

  const alreadyAwarded = mission.points_awarded === true || ['valide', 'paye'].includes(mission.status);

  await db.run(async client => {
    await client.query('UPDATE missions SET status = $2 WHERE id = $1', [mission.id, status]);
    // +10 points UNE seule fois par mission (avant : valide → livre → valide redonnait 10 points à chaque aller-retour).
    if (status === 'valide' && !alreadyAwarded) {
      const creator = (await client.query('SELECT * FROM partners WHERE id = $1', [mission.creator_id])).rows[0];
      if (creator) {
        await client.query('UPDATE partners SET points = $2 WHERE id = $1', [creator.id, (creator.points || 0) + 10]);
        await client.query('UPDATE missions SET points_awarded = true WHERE id = $1', [mission.id]);
        await recomputeTier(client, creator.id);
      }
    }
  });

  audit(req, 'mission_status', { id: mission.id, from: mission.status, to: status });
  res.json({ ok: true });
}));

module.exports = router;
