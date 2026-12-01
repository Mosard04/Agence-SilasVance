// Creator Hub — API côté créateur. Monté sur /api/hub (voir server.js)
const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const db = require('../db');
const password = require('../lib/password');
const ah = require('../lib/asyncRoute');
const sec = require('../middleware/security');
const { checkFingerprint, computeFingerprint } = require('../middleware/fingerprint');

const LoginSchema = z.object({
  email: z.string().max(1000).optional().default(''),
  password: z.string().max(1000).optional().default(''),
});

const router = express.Router();
// TODO-MANUEL (HTTPS) : en ligne, mets NODE_ENV=production et sers le site en HTTPS, sinon le cookie sécurisé ne s'active pas.
const COOKIE = 'creator_token'; // cookie distinct de ceux du client, du partenaire et de l'admin
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-before-deploying';
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
const { PLANS, PLAN_KEYS, publicPlans } = require('../config/hubConfig'); // prix et limites : modifie hubConfig.js
const RANK = Object.fromEntries(PLAN_KEYS.map(k => [k, PLANS[k].rank]));
const stripeProvider = require('../lib/payments/stripeProvider');
const paypalProvider = require('../lib/payments/paypalProvider');
const moncashProvider = require('../lib/payments/moncashProvider');
const natcashProvider = require('../lib/payments/natcashProvider');
const secretsStore = require('../lib/secretsStore');
const { activatePlan } = require('../lib/creatorPlans');
const BASE_URL = () => (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const HTG_PER_USD = Number(process.env.HTG_PER_USD || 130); // même taux affiché que lib/wallet.js/routes/wallet.js — pas une vraie API de change temps réel

const clean = c => ({ id: c.id, email: c.email, name: c.name, handle: c.handle, niche: c.niche, plan: c.plan });
const cookieOpts = () => ({ httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 864e5 });

async function requireCreator(req, res, next) {
  try {
    const p = jwt.verify(req.cookies[COOKIE], SECRET);
    if (p.role !== 'creator') throw new Error('role');
    const { rows } = await db.query('SELECT * FROM creators WHERE id = $1', [p.cid]);
    if (!rows[0]) throw new Error('unknown');
    const fp = await checkFingerprint({ db, sec, table: 'creators', id: rows[0].id, storedFingerprint: rows[0].session_fingerprint, req, event: 'creator' });
    if (!fp.ok) throw new Error('fingerprint');
    req.creator = rows[0];
    next();
  } catch (e) { res.status(401).json({ error: 'Non connecté' }); }
}

/* ---------------- Paliers (public : sert aussi la section du site vitrine) ---------------- */
router.get('/plans', ah(async (req, res) => {
  const [stripeKey, paypalId, paypalSecret, moncashId, moncashSecret,
    natcashPrivateKey, natcashPartnerCode, natcashFunctionCode, natcashUsername, natcashPassword, natcashCallbackUrl] = await Promise.all([
    secretsStore.get('stripe_secret_key'), secretsStore.get('paypal_client_id'), secretsStore.get('paypal_client_secret'),
    secretsStore.get('moncash_client_id'), secretsStore.get('moncash_client_secret'),
    secretsStore.get('natcash_private_key'), secretsStore.get('natcash_partner_code'), secretsStore.get('natcash_function_code'),
    secretsStore.get('natcash_username'), secretsStore.get('natcash_password'), secretsStore.get('natcash_callback_url'),
  ]);
  res.json({
    plans: publicPlans(), currency: 'USD',
    paymentProviders: {
      stripe: !!stripeKey,
      paypal: !!(paypalId && paypalSecret),
      moncash: !!(moncashId && moncashSecret),
      natcash: !!(natcashPrivateKey && natcashPartnerCode && natcashFunctionCode && natcashUsername && natcashPassword && natcashCallbackUrl),
    },
  });
}));

/* ---------------- Auth ---------------- */
// L'inscription libre est fermée : le réseau Créateurs n'accepte plus que des profils
// validés via l'entretien du Gatekeeper IA (voir routes/creatorGatekeeper.js).
router.post('/signup', (req, res) => {
  res.status(410).json({ error: 'signup_closed', message: "L'inscription libre est fermée. Postule via l'entretien de sélection sur /createurs.html." });
});

router.post('/login', ah(async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'Identifiants incorrects' });
  const email = String(parsed.data.email || '').trim().toLowerCase();
  const c = (await db.query('SELECT * FROM creators WHERE email = $1', [email])).rows[0];
  const bad = () => res.status(401).json({ error: 'Identifiants incorrects' });
  if (!c) return bad();
  if (c.lock_until && new Date(c.lock_until).getTime() > Date.now()) return res.status(423).json({ error: 'Compte verrouillé 15 minutes. Réessaie plus tard.' });
  const pw = String(parsed.data.password || '');
  if (!(await password.verify(c.password_hash, pw, c.password_algo))) {
    const fails = (c.failed_attempts || 0) + 1;
    await db.query('UPDATE creators SET failed_attempts = $2, lock_until = $3 WHERE id = $1', [
      c.id, fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MS) : null,
    ]);
    return bad();
  }
  if (c.password_algo !== 'argon2') {
    await db.query('UPDATE creators SET password_hash = $2, password_algo = $3 WHERE id = $1', [c.id, await password.hash(pw), 'argon2']);
  }
  // La connexion réussie "réétablit la confiance" : l'empreinte de session est
  // (re)posée ici, même si l'appareil a changé — sinon un changement légitime
  // d'appareil serait bloqué par le zero-trust dès la requête suivante.
  await db.query('UPDATE creators SET failed_attempts = 0, lock_until = NULL, session_fingerprint = $2 WHERE id = $1', [c.id, computeFingerprint(req)]);
  res.cookie(COOKIE, jwt.sign({ cid: c.id, role: 'creator' }, SECRET, { expiresIn: '7d' }), cookieOpts());
  res.json({ creator: clean(c) });
}));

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

router.post('/scripts', requireCreator, ah(async (req, res) => {
  const b = req.body || {}, c = req.creator;
  const used = +((await db.query(
    "SELECT count(*) FROM creator_scripts WHERE creator_id = $1 AND created_at >= date_trunc('day', now())", [c.id]
  )).rows[0].count);
  const limit = (PLANS[c.plan] || PLANS.free).scriptsPerDay; // null = illimité
  if (limit != null && used >= limit) return res.status(429).json({ error: `Limite de ton palier atteinte (${limit} script${limit > 1 ? 's' : ''} par jour). Reviens demain ou passe au palier supérieur.` });
  const dur = [15, 30, 45, 60].includes(+b.dur) ? +b.dur : 30;
  const s = generateScript({ niche: String(b.niche || '').slice(0, 60), topic: String(b.topic || '').slice(0, 120).trim(), hook: b.hook, dur, cta: b.cta });
  await db.query(
    'INSERT INTO creator_scripts (creator_id, niche, topic, hook_type, duration_sec, cta_type, text) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [c.id, b.niche || '', b.topic || '', b.hook || null, dur, b.cta || null, s.text]
  );
  res.json({ script: s });
}));
router.get('/scripts', requireCreator, ah(async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM creator_scripts WHERE creator_id = $1 ORDER BY created_at DESC LIMIT 20', [req.creator.id]
  );
  res.json({ scripts: rows });
}));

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
router.post('/score', requireCreator, ah(async (req, res) => {
  const n = k => Math.max(0, Math.min(1e9, Number((req.body || {})[k]) || 0));
  const inputs = { fol: n('fol'), views: n('views'), likes: n('likes'), comm: n('comm'), shares: n('shares'), ret: Math.min(100, n('ret')), freq: Math.min(50, n('freq')) };
  const r = computeScore(inputs);
  await db.query(
    'INSERT INTO creator_scores (creator_id, inputs, total, parts, verified) VALUES ($1,$2,$3,$4,false)',
    [req.creator.id, JSON.stringify(inputs), r.total, JSON.stringify(r.parts)]
  );
  res.json({ ...r, inputs, verified: false });
}));
router.get('/score', requireCreator, ah(async (req, res) => {
  const last = (await db.query(
    'SELECT * FROM creator_scores WHERE creator_id = $1 ORDER BY created_at DESC LIMIT 1', [req.creator.id]
  )).rows[0];
  res.json(last ? { ...computeScore(last.inputs), inputs: last.inputs, verified: last.verified } : {});
}));

/* ---------------- Assets, tendances ---------------- */
router.get('/assets', requireCreator, ah(async (req, res) => {
  const rank = RANK[req.creator.plan] || 0;
  const { rows } = await db.query('SELECT * FROM assets');
  res.json({ assets: rows.map(a => {
    const locked = (RANK[a.plan_required] || 0) > rank;
    return { id: a.id, category: a.category, name: a.name, tag: a.tag, planRequired: a.plan_required, locked, licenseVerified: a.license_verified,
      settings: locked ? null : a.settings, fileUrl: locked ? null : a.file_url };
  }) });
}));
router.get('/trends', requireCreator, ah(async (req, res) => {
  const published = (await db.query('SELECT * FROM trend_reports WHERE published = true ORDER BY created_at DESC LIMIT 1')).rows[0];
  const r = published || (await db.query('SELECT * FROM trend_reports ORDER BY created_at DESC LIMIT 1')).rows[0];
  // Bug corrigé : la colonne est is_illustrative (snake_case) mais le front (site/assets/hub.js)
  // lit report.isIllustrative (camelCase) — sans cette conversion, le disclaimer "exemple
  // illustratif" ne s'affichait JAMAIS, même pour un rapport honnêtement marqué illustratif en base.
  const report = r ? { id: r.id, quarter: r.quarter, isIllustrative: r.is_illustrative, published: r.published, items: r.items } : null;
  res.json({ report });
}));

/* ---------------- Missions à fonds bloqués (vue créateur) ---------------- */
router.get('/escrow', requireCreator, ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM escrow_missions WHERE creator_id = $1 ORDER BY created_at DESC', [req.creator.id]);
  res.json({ missions: rows.map(m => ({ id: m.id, title: m.title, amount: Number(m.amount), currency: m.currency, status: m.status, deliverableUrl: m.deliverable_url })) });
}));

router.post('/escrow/:id/deliver', requireCreator, ah(async (req, res) => {
  const m = (await db.query('SELECT * FROM escrow_missions WHERE id = $1 AND creator_id = $2', [+req.params.id, req.creator.id])).rows[0];
  if (!m) return res.status(404).json({ error: 'Mission introuvable' });
  if (m.status !== 'funded') return res.status(409).json({ error: 'Les fonds doivent être bloqués avant la livraison' });
  const url = String((req.body || {}).url || '').trim();
  if (!/^https?:\/\/\S+$/.test(url)) return res.status(400).json({ error: 'Lien de livraison invalide (https://…)' });
  await db.query("UPDATE escrow_missions SET status = 'delivered', deliverable_url = $2, delivered_at = now() WHERE id = $1", [m.id, url]);
  await db.query("INSERT INTO escrow_events (escrow_id, type, actor_role, note) VALUES ($1,'delivered','creator',$2)", [m.id, url]);
  res.json({ ok: true });
}));

/* ---------------- Abonnements : demande seulement, activation après vrai paiement ---------------- */
router.post('/plan/request', requireCreator, ah(async (req, res) => {
  const plan = String((req.body || {}).plan || '');
  if (!PLAN_KEYS.includes(plan) || plan === 'free') return res.status(400).json({ error: 'Palier invalide' });
  await db.query("INSERT INTO subscriptions (creator_id, plan, status, provider_ref) VALUES ($1,$2,'pending_payment',NULL)", [req.creator.id, plan]);
  res.json({ ok: true, message: 'Demande enregistrée. Ton palier sera activé dès réception et confirmation du paiement, ou choisis une passerelle ci-dessus pour payer et activer immédiatement.' });
}));

/* ---------------- Paiement réel du palier (remplace l'activation manuelle
   quand le créateur paie par une des 4 passerelles branchées) ---------------- */
async function loadPayablePlan(req, res) {
  const plan = String((req.body || {}).plan || '');
  if (!PLAN_KEYS.includes(plan) || plan === 'free') { res.status(400).json({ error: 'invalid_plan' }); return null; }
  return plan;
}

router.post('/plan/pay/stripe', requireCreator, ah(async (req, res) => {
  const plan = await loadPayablePlan(req, res);
  if (!plan) return;
  if (!(await stripeProvider.isConfigured())) return res.status(503).json({ error: 'stripe_not_configured' });

  const sub = (await db.query(
    `INSERT INTO subscriptions (creator_id, plan, status) VALUES ($1,$2,'pending_payment') RETURNING id`, [req.creator.id, plan]
  )).rows[0];
  try {
    const { reference, url } = await stripeProvider.createCheckoutSession({
      amountUsd: PLANS[plan].price, currency: 'usd', productName: `Palier ${PLANS[plan].label} — Zile Creator Hub`,
      referenceId: `hub-plan-${sub.id}`, metadata: { purpose: 'creator_plan', subscriptionId: String(sub.id) },
      successUrl: `${BASE_URL()}/hub.html?plan=success`, cancelUrl: `${BASE_URL()}/hub.html?plan=cancelled`,
    });
    await db.query('UPDATE subscriptions SET payment_provider = $2, payment_url = $3 WHERE id = $1', [sub.id, 'stripe', url]);
    res.json({ ok: true, url, reference });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.post('/plan/pay/paypal', requireCreator, ah(async (req, res) => {
  const plan = await loadPayablePlan(req, res);
  if (!plan) return;
  if (!(await paypalProvider.isConfigured())) return res.status(503).json({ error: 'paypal_not_configured' });

  const sub = (await db.query(
    `INSERT INTO subscriptions (creator_id, plan, status) VALUES ($1,$2,'pending_payment') RETURNING id`, [req.creator.id, plan]
  )).rows[0];
  try {
    const { reference, approveUrl } = await paypalProvider.createOrder({
      invoiceId: `hub-plan-${sub.id}`, amountUsd: PLANS[plan].price, currency: 'USD',
      returnUrl: `${BASE_URL()}/api/hub/plan/pay/paypal/${sub.id}/return`, cancelUrl: `${BASE_URL()}/hub.html?plan=cancelled`,
    });
    await db.query('UPDATE subscriptions SET payment_provider = $2, payment_url = $3, provider_ref = $4 WHERE id = $1', [sub.id, 'paypal', approveUrl, reference]);
    res.json({ ok: true, url: approveUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/plan/pay/paypal/:id/return', ah(async (req, res) => {
  const sub = (await db.query('SELECT * FROM subscriptions WHERE id = $1', [+req.params.id])).rows[0];
  if (!sub || sub.status !== 'pending_payment' || sub.payment_provider !== 'paypal') return res.redirect(`${BASE_URL()}/hub.html?plan=unknown`);
  try {
    const capture = await paypalProvider.captureOrder(sub.provider_ref);
    if (capture.status === 'COMPLETED') {
      await activatePlan(sub.creator_id, sub.plan, sub.provider_ref);
      return res.redirect(`${BASE_URL()}/hub.html?plan=success`);
    }
    return res.redirect(`${BASE_URL()}/hub.html?plan=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/hub.html?plan=failed`);
  }
}));

router.post('/plan/pay/moncash', requireCreator, ah(async (req, res) => {
  const plan = await loadPayablePlan(req, res);
  if (!plan) return;
  if (!(await moncashProvider.isConfigured())) return res.status(503).json({ error: 'moncash_not_configured' });

  const sub = (await db.query(
    `INSERT INTO subscriptions (creator_id, plan, status) VALUES ($1,$2,'pending_payment') RETURNING id`, [req.creator.id, plan]
  )).rows[0];
  try {
    const { reference, redirectUrl } = await moncashProvider.createPayment({ invoiceId: `hubplan${sub.id}`, amountHtg: PLANS[plan].price * HTG_PER_USD });
    await db.query('UPDATE subscriptions SET payment_provider = $2, payment_url = $3, provider_ref = $4 WHERE id = $1', [sub.id, 'moncash', redirectUrl, reference]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/plan/pay/moncash/:id/return', ah(async (req, res) => {
  const sub = (await db.query('SELECT * FROM subscriptions WHERE id = $1', [+req.params.id])).rows[0];
  if (!sub || sub.status !== 'pending_payment' || sub.payment_provider !== 'moncash') return res.redirect(`${BASE_URL()}/hub.html?plan=unknown`);
  try {
    const result = await moncashProvider.verifyPaymentByOrderId(sub.provider_ref);
    if (result.successful) {
      await activatePlan(sub.creator_id, sub.plan, sub.provider_ref);
      return res.redirect(`${BASE_URL()}/hub.html?plan=success`);
    }
    return res.redirect(`${BASE_URL()}/hub.html?plan=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/hub.html?plan=failed`);
  }
}));

router.post('/plan/pay/natcash', requireCreator, ah(async (req, res) => {
  const plan = await loadPayablePlan(req, res);
  if (!plan) return;
  if (!(await natcashProvider.isConfigured())) return res.status(503).json({ error: 'natcash_not_configured' });

  const sub = (await db.query(
    `INSERT INTO subscriptions (creator_id, plan, status) VALUES ($1,$2,'pending_payment') RETURNING id`, [req.creator.id, plan]
  )).rows[0];
  const orderNumber = `hubplan${sub.id}-${Date.now()}`;
  try {
    const { redirectUrl } = await natcashProvider.createPayment({ orderNumber, amountHtg: PLANS[plan].price * HTG_PER_USD });
    await db.query('UPDATE subscriptions SET payment_provider = $2, payment_url = $3, provider_ref = $4 WHERE id = $1', [sub.id, 'natcash', redirectUrl, orderNumber]);
    res.json({ ok: true, url: redirectUrl });
  } catch (err) {
    return res.status(502).json({ error: 'payment_provider_error', message: err.message });
  }
}));

router.get('/plan/pay/natcash/:id/return', ah(async (req, res) => {
  const sub = (await db.query('SELECT * FROM subscriptions WHERE id = $1', [+req.params.id])).rows[0];
  if (!sub || sub.status !== 'pending_payment' || sub.payment_provider !== 'natcash') return res.redirect(`${BASE_URL()}/hub.html?plan=unknown`);
  try {
    const result = await natcashProvider.verifyPaymentByOrderId(sub.provider_ref);
    if (result.successful) {
      await activatePlan(sub.creator_id, sub.plan, sub.provider_ref);
      return res.redirect(`${BASE_URL()}/hub.html?plan=success`);
    }
    return res.redirect(`${BASE_URL()}/hub.html?plan=failed`);
  } catch (err) {
    return res.redirect(`${BASE_URL()}/hub.html?plan=failed`);
  }
}));

module.exports = router;
