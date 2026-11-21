// Creator Hub — API côté créateur. Monté sur /api/hub (voir server.js)
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();
// TODO-MANUEL (HTTPS) : en ligne, mets NODE_ENV=production et sers le site en HTTPS, sinon le cookie sécurisé ne s'active pas.
const COOKIE = 'creator_token'; // cookie distinct de ceux du client, du partenaire et de l'admin
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
const { PLANS, PLAN_KEYS, publicPlans } = require('../config/hubConfig'); // prix et limites : modifie hubConfig.js
const RANK = Object.fromEntries(PLAN_KEYS.map(k => [k, PLANS[k].rank]));
const now = () => new Date().toISOString();

const clean = c => ({ id: c.id, email: c.email, name: c.name, handle: c.handle, niche: c.niche, plan: c.plan });
const cookieOpts = () => ({ httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 864e5 });

function requireCreator(req, res, next) {
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    if (p.role !== 'creator') throw new Error('role');
    const c = db.get('creators').find({ id: p.cid }).value();
    if (!c) throw new Error('unknown');
    req.creator = c;
    next();
  } catch (e) { res.status(401).json({ error: 'Non connecté' }); }
}

/* ---------------- Paliers (public : sert aussi la section du site vitrine) ---------------- */
router.get('/plans', (req, res) => res.json({ plans: publicPlans(), currency: 'USD' }));

/* ---------------- Auth ---------------- */
router.post('/signup', (req, res) => {
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const name = String(b.name || '').trim().slice(0, 80);
  const password = String(b.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-mail invalide' });
  if (!name) return res.status(400).json({ error: 'Nom requis' });
  if (password.length < 8) return res.status(400).json({ error: 'Mot de passe : 8 caractères minimum' });
  if (db.get('creators').find({ email }).value()) return res.status(409).json({ error: 'Un compte existe déjà avec cet e-mail' });
  const c = {
    id: db.nextId('creators'), email, password_hash: bcrypt.hashSync(password, 10), name,
    handle: String(b.handle || '').trim().slice(0, 40), niche: String(b.niche || '').trim().slice(0, 60),
    platforms: Array.isArray(b.platforms) ? b.platforms.slice(0, 6).map(String) : [],
    country: String(b.country || '').slice(0, 2).toUpperCase(), plan: 'free',
    marketingConsent: b.marketingConsent === true, // jamais coché par défaut
    failedAttempts: 0, lockUntil: null, createdAt: now(),
  };
  db.get('creators').push(c).write();
  res.cookie(COOKIE, jwt.sign({ cid: c.id, role: 'creator' }, SECRET, { expiresIn: '7d' }), cookieOpts());
  res.status(201).json({ creator: clean(c) });
});

router.post('/login', (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const c = db.get('creators').find({ email }).value();
  const bad = () => res.status(401).json({ error: 'Identifiants incorrects' });
  if (!c) return bad();
  if (c.lockUntil && c.lockUntil > Date.now()) return res.status(423).json({ error: 'Compte verrouillé 15 minutes. Réessaie plus tard.' });
  if (!bcrypt.compareSync(String((req.body || {}).password || ''), c.password_hash)) {
    const fails = (c.failedAttempts || 0) + 1;
    db.get('creators').find({ id: c.id }).assign({ failedAttempts: fails >= MAX_FAILS ? 0 : fails, lockUntil: fails >= MAX_FAILS ? Date.now() + LOCK_MS : null }).write();
    return bad();
  }
  db.get('creators').find({ id: c.id }).assign({ failedAttempts: 0, lockUntil: null }).write();
  res.cookie(COOKIE, jwt.sign({ cid: c.id, role: 'creator' }, SECRET, { expiresIn: '7d' }), cookieOpts());
  res.json({ creator: clean(c) });
});

router.post('/logout', (req, res) => { res.clearCookie(COOKIE); res.json({ ok: true }); });
router.get('/me', requireCreator, (req, res) => res.json({ creator: clean(req.creator) }));

/* ---------------- Générateur de scripts ---------------- */
const HOOKS = {
  curio: ['Personne ne te dit ça sur {t}, et ça coûte cher.', 'Ce que j’ai découvert sur {t} m’a pris 6 mois à comprendre.', 'Si tu fais {t} comme tout le monde, tu perds du temps.'],
  contra: ['Arrête de faire {t} comme on te l’a appris.', '{t} : le conseil le plus populaire est aussi le pire.', 'Non, {t} n’a pas besoin d’être compliqué.'],
  chiffre: ['3 erreurs sur {t} qui te freinent sans que tu le saches.', 'En 30 secondes, je te montre comment réussir {t}.', '5 choses que je ferais différemment sur {t} si je recommençais.'],
  douleur: ['Tu galères avec {t} ? Voici pourquoi.', 'Si {t} te prend trop de temps, regarde ça.', 'Ton problème avec {t} n’est pas celui que tu crois.'],
};
const LOOPS = ['Mais attends, c’est l’erreur n°2 qui change tout.', 'Et le dernier point, personne n’ose le dire.', 'Reste jusqu’à la fin : le résultat va te surprendre.', 'Ça, c’est la partie facile. Voici la vraie astuce.'];
const CTAS = {
  follow: 'Si ça t’a servi, abonne-toi : je partage ça chaque semaine.', comment: 'Dis-moi en commentaire : tu en es où sur {t} ?',
  save: 'Enregistre cette vidéo, tu en auras besoin au moment de passer à l’action.', dm: 'Écris-moi “{t}” en message privé et je t’envoie le modèle.',
};
const pick = a => a[Math.floor(Math.random() * a.length)];

// TODO-MANUEL (IA) : pour de vrais scripts générés par IA, remplace le corps de cette fonction
// par un appel à l'API Claude (https://docs.claude.com). La clé va dans server/.env
// (ANTHROPIC_API_KEY), lue via config/hubConfig.js. Jamais dans le navigateur.
// Tant que ce n'est pas fait, ce sont des modèles de structure.
function generateScript({ niche, topic, hook, dur, cta }) {
  const t = topic || 'ton sujet', h = pick(HOOKS[hook] || HOOKS.curio).replace(/{t}/g, t);
  const pts = Math.max(2, Math.round(dur / 12)), body = [];
  for (let i = 1; i <= pts; i++) body.push(`Point ${i} : une idée simple sur ${t}, un exemple concret de ${niche || 'ta niche'}, une phrase d’action.` + (i < pts ? ' ' + pick(LOOPS) : ''));
  const c = (CTAS[cta] || CTAS.follow).replace(/{t}/g, t);
  return { hook: h, body, cta: c, words: Math.round(dur * 2.5), text: `${h}\n\n${body.join('\n\n')}\n\n${c}` };
}

router.post('/scripts', requireCreator, (req, res) => {
  const b = req.body || {}, c = req.creator;
  const today = now().slice(0, 10);
  const used = db.get('creator_scripts').filter(s => s.creatorId === c.id && s.createdAt.startsWith(today)).size().value();
  const limit = (PLANS[c.plan] || PLANS.free).scriptsPerDay; // null = illimité
  if (limit != null && used >= limit) return res.status(429).json({ error: `Limite de ton palier atteinte (${limit} script${limit > 1 ? 's' : ''} par jour). Reviens demain ou passe au palier supérieur.` });
  const dur = [15, 30, 45, 60].includes(+b.dur) ? +b.dur : 30;
  const s = generateScript({ niche: String(b.niche || '').slice(0, 60), topic: String(b.topic || '').slice(0, 120).trim(), hook: b.hook, dur, cta: b.cta });
  db.get('creator_scripts').push({ id: db.nextId('creator_scripts'), creatorId: c.id, niche: b.niche || '', topic: b.topic || '', hookType: b.hook, durationSec: dur, ctaType: b.cta, text: s.text, createdAt: now() }).write();
  res.json({ script: s });
});
router.get('/scripts', requireCreator, (req, res) =>
  res.json({ scripts: db.get('creator_scripts').filter({ creatorId: req.creator.id }).takeRight(20).reverse().value() }));

/* ---------------- Neuro-Score (formule ouverte, données déclaratives) ---------------- */
function computeScore(d) {
  const cl = x => Math.max(0, Math.min(1, x));
  const eng = d.views ? (d.likes + d.comm + d.shares) / d.views : 0;
  const parts = [
    { label: 'Engagement (likes, commentaires, partages / vues)', ratio: cl(eng / 0.10), weight: 35 },
    { label: 'Rétention moyenne', ratio: cl(d.ret / 70), weight: 25 },
    { label: 'Régularité (publications / semaine)', ratio: cl(d.freq / 5), weight: 20 },
    { label: 'Portée relative (vues moyennes / abonnés)', ratio: d.fol ? cl((d.views / d.fol) / 0.5) : 0, weight: 20 },
  ];
  const total = Math.round(parts.reduce((s, p) => s + p.ratio * p.weight, 0));
  const level = total >= 75 ? 'Autorité forte' : total >= 50 ? 'En construction solide' : total >= 30 ? 'Base à renforcer' : 'Départ';
  const weakest = parts.slice().sort((a, b) => a.ratio * a.weight - b.ratio * b.weight)[0].label.split(' (')[0];
  return { total, parts, level, weakest };
}
router.post('/score', requireCreator, (req, res) => {
  const n = k => Math.max(0, Math.min(1e9, Number((req.body || {})[k]) || 0));
  const inputs = { fol: n('fol'), views: n('views'), likes: n('likes'), comm: n('comm'), shares: n('shares'), ret: Math.min(100, n('ret')), freq: Math.min(50, n('freq')) };
  const r = computeScore(inputs);
  db.get('creator_scores').push({ id: db.nextId('creator_scores'), creatorId: req.creator.id, inputs, total: r.total, parts: r.parts, verified: false, createdAt: now() }).write();
  res.json({ ...r, inputs, verified: false });
});
router.get('/score', requireCreator, (req, res) => {
  const last = db.get('creator_scores').filter({ creatorId: req.creator.id }).last().value();
  res.json(last ? { ...computeScore(last.inputs), inputs: last.inputs, verified: last.verified } : {});
});

/* ---------------- Assets, tendances ---------------- */
router.get('/assets', requireCreator, (req, res) => {
  const rank = RANK[req.creator.plan] || 0;
  res.json({ assets: db.get('assets').value().map(a => {
    const locked = (RANK[a.planRequired] || 0) > rank;
    return { id: a.id, category: a.category, name: a.name, tag: a.tag, planRequired: a.planRequired, locked, licenseVerified: a.licenseVerified,
      settings: locked ? null : a.settings, fileUrl: locked ? null : a.fileUrl };
  }) });
});
router.get('/trends', requireCreator, (req, res) => {
  const r = db.get('trend_reports').filter({ published: true }).last().value() || db.get('trend_reports').last().value();
  res.json({ report: r || null });
});

/* ---------------- Missions à fonds bloqués (vue créateur) ---------------- */
router.get('/escrow', requireCreator, (req, res) =>
  res.json({ missions: db.get('escrow_missions').filter({ creatorId: req.creator.id }).reverse().value().map(m => ({ id: m.id, title: m.title, amount: m.amount, currency: m.currency, status: m.status, deliverableUrl: m.deliverableUrl })) }));

router.post('/escrow/:id/deliver', requireCreator, (req, res) => {
  const m = db.get('escrow_missions').find({ id: +req.params.id, creatorId: req.creator.id }).value();
  if (!m) return res.status(404).json({ error: 'Mission introuvable' });
  if (m.status !== 'funded') return res.status(409).json({ error: 'Les fonds doivent être bloqués avant la livraison' });
  const url = String((req.body || {}).url || '').trim();
  if (!/^https?:\/\/\S+$/.test(url)) return res.status(400).json({ error: 'Lien de livraison invalide (https://…)' });
  db.get('escrow_missions').find({ id: m.id }).assign({ status: 'delivered', deliverableUrl: url, deliveredAt: now() }).write();
  db.get('escrow_events').push({ id: db.nextId('escrow_events'), escrowId: m.id, type: 'delivered', actorRole: 'creator', note: url, at: now() }).write();
  res.json({ ok: true });
});

/* ---------------- Abonnements : demande seulement, activation après vrai paiement ---------------- */
router.post('/plan/request', requireCreator, (req, res) => {
  const plan = String((req.body || {}).plan || '');
  if (!PLAN_KEYS.includes(plan) || plan === 'free') return res.status(400).json({ error: 'Palier invalide' });
  db.get('subscriptions').push({ id: db.nextId('subscriptions'), creatorId: req.creator.id, plan, status: 'pending_payment', startedAt: now(), providerRef: null }).write();
  // TODO-MANUEL (paiement auto) : pour activer le palier sans intervention, ajoute une route webhook
  // (ex. Stripe : checkout.session.completed) qui appelle la même logique que
  // POST /api/admin-hub/creators/:id/plan. Sans webhook, tu confirmes à la main depuis l'admin.
  res.json({ ok: true, message: 'Demande enregistrée. Ton palier sera activé dès réception et confirmation du paiement.' });
});

module.exports = router;
