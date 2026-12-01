require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const path = require('path');
const PDFDocument = require('pdfkit');
const hubRoutes = require('./routes/hub');
const hubAdminRoutes = require('./routes/hubAdmin');
const { requireAdminAuth: requireAdmin } = require('./middleware/adminAuth');
const authRoutes = require('./routes/auth');
const portalRoutes = require('./routes/portal');
const invoiceRoutes = require('./routes/invoices');
const walletRoutes = require('./routes/wallet');
const leadsRoutes = require('./routes/leads');
const quotesRoutes = require('./routes/quotes');
const documentsRoutes = require('./routes/documents');
const escrowRoutes = require('./routes/escrow');
const blogRoutes = require('./routes/blog');
const leadMagnetsRoutes = require('./routes/leadMagnets');
const donationsRoutes = require('./routes/donations');
const pageVariantsRoutes = require('./routes/pageVariants');
const ah = require('./lib/asyncRoute');
const auditRoutes = require('./routes/audit');
const statsRoutes = require('./routes/stats');
const partnerAuthRoutes = require('./routes/partnerAuth');
const commissionsRoutes = require('./routes/commissions');
const adminAuthRoutes = require('./routes/adminAuth');
const adminRoutes = require('./routes/admin');
const videosRoutes = require('./routes/videos');
const creatorApplicationsRoutes = require('./routes/creatorApplications');
const creatorMissionsRoutes = require('./routes/creatorMissions');
const creatorsPublicRoutes = require('./routes/creatorsPublic');
const neuroCloserRoutes = require('./routes/neuroCloser');
const creatorGatekeeperRoutes = require('./routes/creatorGatekeeper');
const adActionsRoutes = require('./routes/adActions');
const vipEscalationMiddleware = require('./middleware/vipEscalation');
const { loginLimiter, formLimiter, generalLimiter, chatLimiter } = require('./middleware/rateLimiters');
const sec = require('./middleware/security');
sec.bootChecks();            
const DEFAULT_SECRET = 'dev-secret-change-me-before-deploying';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_SECRET) {
  console.warn('');
  console.warn('  ⚠️  ATTENTION SÉCURITÉ : JWT_SECRET n\'est pas configuré (ou utilise la valeur par défaut).');
  console.warn('     Copie server/.env.example en server/.env et mets une vraie valeur secrète');
  console.warn('     AVANT toute mise en ligne réelle. En local pour tester, ce n\'est pas bloquant.');
  console.warn('');
}

// Discrétion : l'Espace Admin ne vit pas forcément sur "/admin" — un chemin
// secret, défini dans server/.env (ADMIN_SECRET_PATH), est beaucoup plus dur à
// deviner pour un scanner automatique (dirb/gobuster testent "/admin" en priorité,
// jamais une valeur aléatoire). Ce n'est qu'une couche d'obscurité en plus du
// vrai mur de sécurité (mot de passe Argon2id + TOTP) — pas un remplacement.
const ADMIN_PATH = (process.env.ADMIN_SECRET_PATH || 'admin').replace(/^\/+|\/+$/g, '');
if (ADMIN_PATH === 'admin') {
  console.warn('');
  console.warn('  ⚠️  DISCRÉTION : ADMIN_SECRET_PATH n\'est pas défini — l\'Espace Admin reste sur "/admin",');
  console.warn('     le premier chemin que tente n\'importe quel scanner automatique. Mets une valeur');
  console.warn('     aléatoire dans server/.env (et dans site/assets/zile-nav.js, même valeur) avant la mise en ligne.');
  console.warn('');
}

const app = express();
app.use(sec.forceHttps);
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1); // correct client IPs behind a reverse proxy (Nginx/Cloudflare) once deployed

// Honeypot + ban IP automatique : posé tout en haut, avant tout le reste — une IP
// déjà bannie, ou qui vient de toucher un piège, ne doit consommer aucune autre
// ressource du serveur (pas de helmet, pas de parsing JSON, rien).
const honeypot = require('./middleware/honeypot');
app.use(honeypot.middleware(ADMIN_PATH));

// ---- Security headers (helmet: sets CSP, X-Frame-Options, HSTS, etc.) ----
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
    },
  },
}));

// Webhook Stripe : DOIT recevoir le corps BRUT (pas déjà parsé en JSON) pour
// que la vérification de signature fonctionne — monté AVANT express.json()
// global ci-dessous, avec son propre parseur express.raw() réservé à cette
// seule route (voir lib/payments/stripeProvider.js). Public par nature (Stripe
// l'appelle depuis ses propres serveurs, jamais depuis un navigateur) — la
// sécurité vient de la vérification de signature, pas d'une authentification
// de session.
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const db = require('./db');
  const stripeProvider = require('./lib/payments/stripeProvider');
  let event;
  try {
    event = await stripeProvider.constructWebhookEvent(req.body, req.headers['stripe-signature']);
  } catch (err) {
    console.warn('  ⚠️  Webhook Stripe rejeté (signature invalide ou non configuré) :', err.message);
    return res.status(400).send('signature invalide');
  }

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = event.data.object;
    const meta = session.metadata || {};
    if (meta.purpose === 'wallet_topup' && meta.walletTopupId) {
      // Recharge de portefeuille (voir lib/wallet.js) — completeTopup() est
      // idempotent, donc un webhook Stripe renvoyé deux fois ne crédite jamais deux fois.
      const walletLib = require('./lib/wallet');
      await walletLib.completeTopup(Number(meta.walletTopupId));
    } else if (meta.purpose === 'creator_plan' && meta.subscriptionId) {
      // Palier Hub Créateurs (voir lib/creatorPlans.js) — idempotent : si déjà
      // activé (status != 'pending_payment'), ne réactive rien deux fois.
      const sub = (await db.query('SELECT * FROM subscriptions WHERE id = $1', [Number(meta.subscriptionId)])).rows[0];
      if (sub && sub.status === 'pending_payment') {
        const creatorPlans = require('./lib/creatorPlans');
        await creatorPlans.activatePlan(sub.creator_id, sub.plan, session.id);
      }
    } else if (meta.purpose === 'donation' && meta.donationId) {
      // Don (voir routes/donations.js) — idempotent : ne transitionne que depuis 'pending'.
      await db.query("UPDATE donations SET status = 'completed', completed_at = now() WHERE id = $1 AND status = 'pending'", [Number(meta.donationId)]);
    } else if (meta.purpose === 'escrow_fund' && meta.missionId) {
      // Financement d'une mission à fonds bloqués (voir routes/escrow.js) —
      // idempotent : ne transitionne que depuis 'published'.
      const { rows } = await db.query(
        "UPDATE escrow_missions SET status = 'funded', funded_at = now(), provider_ref = $2 WHERE id = $1 AND status = 'published' RETURNING id",
        [Number(meta.missionId), session.id]
      );
      if (rows[0]) {
        await db.query("INSERT INTO escrow_events (escrow_id, type, actor_role, note) VALUES ($1,'fund','brand',$2)", [rows[0].id, session.id]);
      }
    } else {
      const invoiceId = Number(meta.invoiceId);
      if (invoiceId) {
        await db.query(
          "UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1 AND payment_reference = $2 AND status != 'paid'",
          [invoiceId, session.id]
        );
        await db.query(
          `INSERT INTO payment_events (invoice_id, provider, event_type, raw_payload) VALUES ($1,'stripe',$2,$3)`,
          [invoiceId, event.type, JSON.stringify({ sessionId: session.id, paymentStatus: session.payment_status })]
        );
      }
    }
  }
  res.json({ received: true });
});

// ---- Webhook WhatsApp Business Cloud API (Meta) — voir lib/whatsapp.js.
// GET : challenge de vérification (posé une seule fois dans le tableau de bord
// développeur Meta). POST : notifications de messages entrants, signature
// X-Hub-Signature-256 vérifiée sur le corps BRUT avant tout JSON.parse —
// jamais confiance dans un webhook qui ne la fournit pas ou ne correspond pas.
app.get('/api/webhooks/whatsapp', async (req, res) => {
  const whatsapp = require('./lib/whatsapp');
  const challenge = await whatsapp.verifyWebhookChallenge({
    mode: req.query['hub.mode'], verifyToken: req.query['hub.verify_token'], challenge: req.query['hub.challenge'],
  });
  if (challenge == null) return res.status(403).send('forbidden');
  res.status(200).send(challenge);
});

app.post('/api/webhooks/whatsapp', express.raw({ type: 'application/json' }), async (req, res) => {
  const whatsapp = require('./lib/whatsapp');
  const valid = await whatsapp.isValidSignature(req.body, req.headers['x-hub-signature-256']);
  if (!valid) {
    console.warn('  ⚠️  Webhook WhatsApp rejeté (signature invalide ou non configuré).');
    return res.status(403).send('signature invalide');
  }
  const db = require('./db');
  let payload;
  try { payload = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).send('payload invalide'); }

  const inbound = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const msg of value.messages || []) {
        const body = (msg.text && msg.text.body) || '';
        await db.query(
          `INSERT INTO whatsapp_messages (direction, wa_message_id, from_number, to_number, body, raw_payload)
           VALUES ('inbound',$1,$2,$3,$4,$5)`,
          [msg.id, msg.from, (value.metadata && value.metadata.display_phone_number) || '', body, JSON.stringify(msg)]
        );
        if (body) inbound.push({ from: msg.from, body });
      }
    }
  }
  // Répond à Meta IMMÉDIATEMENT (Meta retente le webhook s'il ne reçoit pas un 200
  // assez vite) — la réponse de l'agent IA (appel Claude, quelques secondes) se fait
  // ensuite, sans bloquer cette réponse. Voir lib/whatsappAgent.js pour la fermeture
  // de l'écart "message reçu mais jamais répondu" (TODO_ECOSYSTEM.md).
  res.json({ received: true });

  for (const { from, body } of inbound) {
    const whatsappAgent = require('./lib/whatsappAgent');
    whatsappAgent.handleInboundMessage(req, { fromNumber: from, body }).catch(err => {
      console.error('Agent WhatsApp — échec du traitement du message entrant :', err.message);
    });
  }
});

app.use(express.json({ limit: '100kb' })); // caps payload size — blocks oversized-body abuse
app.use(cookieParser());

// Jeton anti-CSRF : posé globalement (pas seulement sur /api) pour que le cookie
// existe dès le premier chargement d'une page HTML, avant même la première requête
// POST du visiteur — voir middleware/security.js pour le détail du mécanisme.
app.use(sec.ensureCsrfCookie);

// Routes Mastra authentifiées par clé API (en-tête X-Agency-Key, voir
// server/middleware/agencyAuth.js), pas par cookie de session — exemption CSRF
// explicitement autorisée par l'utilisateur, étroite par chemin EXACT (voir
// skipCsrf dans middleware/security.js) : seules ces deux routes sautent la
// vérification, tout le reste de /api/* reste protégé normalement.
app.use('/api/rag', (req, res, next) => { req.skipCsrf = true; next(); });
app.use('/api/agents', (req, res, next) => { req.skipCsrf = true; next(); });

app.use('/api', sec.sameOrigin);
app.use('/api', sec.verifyCsrf);
app.use('/api', generalLimiter);

// Par défaut, rien sous /api n'est mis en cache (navigateur, proxy, ou futur CDN) —
// la plupart de ces routes dépendent d'un cookie de session et ne doivent jamais
// être servies à quelqu'un d'autre que la personne qui les a demandées. Les
// quelques routes vraiment publiques et identiques pour tout le monde ci-dessous
// remplacent explicitement ce défaut par un cache public court — c'est seulement
// celles-là qu'un CDN mis en place plus tard pourra effectivement mettre en cache.
app.use('/api', sec.noStore);
app.use('/api/stats/counters', sec.publicCache(30));
app.use('/api/creators/showcase', sec.publicCache(60));
app.use('/api/creator-applications/count', sec.publicCache(60));
app.use('/api/leads/count', sec.publicCache(60));
app.use('/api/quotes/config', sec.publicCache(300));
app.use('/api/blog', sec.publicCache(120));
app.use('/api/audit/count', sec.publicCache(60));
app.use('/api/hub/plans', sec.publicCache(300));

// ---- Real API (auth, portal data, PDF invoices, contact leads, diagnostic audit, live counters) ----
app.use('/api/auth/login', loginLimiter);
app.use('/api/partner-auth/login', loginLimiter);
app.use(`/api/${ADMIN_PATH}-auth/login`, loginLimiter);
app.use('/api/leads', formLimiter, vipEscalationMiddleware);
app.use('/api/audit', formLimiter, vipEscalationMiddleware);
app.use('/api/creator-applications', formLimiter);
app.use('/api/neuro-closer/start', formLimiter);
app.use('/api/creator-gatekeeper/start', formLimiter);
app.use('/api/neuro-closer/message', chatLimiter);
app.use('/api/creator-gatekeeper/message', chatLimiter);
app.use('/api/creator-gatekeeper/hitl-decide', loginLimiter); // lien à token : même rigueur qu'un login contre le brute-force
app.use('/api/ad-actions/decide', loginLimiter); // idem : lien à token, dépense réelle derrière
app.use('/api/hub/login', loginLimiter);
app.use('/api/hub', hubRoutes);
app.use(`/api/${ADMIN_PATH}-hub`, hubAdminRoutes(requireAdmin));
app.use('/api/auth', authRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/quotes', quotesRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api/escrow', escrowRoutes);
app.use('/api/donations', donationsRoutes);
app.use('/api/page-variants', pageVariantsRoutes);
app.use('/api/blog', blogRoutes);
app.use('/api/lead-magnets', leadMagnetsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/partner-auth', partnerAuthRoutes);
app.use('/api/commissions', commissionsRoutes);
app.use(`/api/${ADMIN_PATH}-auth`, adminAuthRoutes);
app.use(`/api/${ADMIN_PATH}`, adminRoutes);
app.use('/api/videos', videosRoutes);
app.use('/api/creator-applications', creatorApplicationsRoutes);
app.use('/api/my-missions', creatorMissionsRoutes);
app.use('/api/creators', creatorsPublicRoutes);
app.use('/api/neuro-closer', neuroCloserRoutes);
app.use('/api/creator-gatekeeper', creatorGatekeeperRoutes);
app.use('/api/ad-actions', adActionsRoutes);

// ---- Health check (pour le load balancer / orchestrateur — doit répondre vite et sans DB) ----
app.get('/healthz', (req, res) => res.status(200).json({ status: 'ok', pid: process.pid }));


// ---- Pilot Diagnostic PDF Generator (Limanet / Artibonite) ----
const diagnosticsDemo = Object.freeze({
  "1": {
    ecole: "Collège Faustin 1er",
    directeur: "M. Michelet Joseph",
    constat: "L'établissement maintient une communication active sur sa page Facebook officielle, démontrant une ouverture aux outils numériques. Toutefois, aucune plateforme dédiée de révision interactive en ligne n'est actuellement accessible pour soutenir les élèves de 9e AF et de NS4 en dehors des heures de cours.",
    pistes: [
      "1. Continuité pédagogique : Mettre à disposition des élèves de 9e AF et NS4 un portail structuré de cours et d'exercices corrigés en Mathématiques, Physique et Chimie.",
      "2. Allègement de la charge enseignante : Permettre aux professeurs de s'appuyer sur des modules de révision standardisés avant les évaluations officielles.",
      "3. Valorisation institutionnelle : Positionner le Collège Faustin 1er parmi les établissements pionniers de l'Artibonite intégrant l'innovation éducative."
    ]
  },
  "2": {
    ecole: "Collège Divine Miséricorde (Collège Jean-Paul II)",
    directeur: "M. Victesse Nicholas",
    constat: "L'établissement anime régulièrement sa présence numérique sur Facebook pour informer sa communauté. Cependant, l'absence d'un espace numérique de révision limite la possibilité pour les candidats de 9e AF et de NS4 de s'entraîner de manière autonome sur les matières scientifiques.",
    pistes: [
      "1. Renforcement ciblé en sciences : Offrir aux élèves un accès encadré à des rappels de cours et séries d'exercices en Mathématiques, Physique et Chimie.",
      "2. Suivi global anonymisé : Dotation d'indicateurs statistiques globaux permettant à la direction d'observer l'assiduité numérique par matière sans données personnelles d'élèves.",
      "3. Modernisation de l'offre : Proposer un abonnement institutionnel groupé à coût maîtrisé, renforçant l'attractivité de l'établissement auprès des familles."
    ]
  },
  "3": {
    ecole: "Collège Diocésain Saint-Paul",
    directeur: "Révérend Père Ramond",
    constat: "L'institution bénéficie d'une forte légitimité éducative et d'une page Facebook active. L'analyse des canaux publics montre toutefois qu'aucun portail numérique de soutien scolaire n'est encore déployé pour accompagner les élèves de 9e AF et de NS4 à domicile.",
    pistes: [
      "1. Encadrement scientifique extrascolaire : Compléter l'enseignement présentiel par une bibliothèque numérique de cours structurés en Mathématiques, Physique et Chimie.",
      "2. Équité d'accès aux ressources : Garantir à chaque élève la possibilité de revoir les notions fondamentales à son propre rythme en dehors de la classe.",
      "3. Partenariat clé en main : Déploiement rapide d'une solution éducative supervisée par la direction, sans infrastructure technique lourde à gérer."
    ]
  }
});

app.get('/api/demo-diagnostic/:id', (req, res) => {
  const id = String(req.params.id || '');
  if (!Object.prototype.hasOwnProperty.call(diagnosticsDemo, id)) {
    return res.status(404).json({ error: 'Diagnostic introuvable' });
  }

  const data = diagnosticsDemo[id];
  const safeFilename = data.ecole
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_');

  const doc = new PDFDocument({ margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Diagnostic_${safeFilename}.pdf"`);
  doc.pipe(res);

  doc.fontSize(16).text('ZILE GROUP — DIAGNOSTIC PÉDAGOGIQUE & NUMÉRIQUE', { align: 'center' });
  doc.fontSize(10).text('Initiative Éducative Limanet | Département de l’Artibonite, République d’Haïti', { align: 'center' });
  doc.moveDown(1.5);

  doc.fontSize(12).text(`Établissement : ${data.ecole}`);
  doc.text(`À l'attention de : ${data.directeur}, Directeur`);
  doc.text(`Matières ciblées : Mathématiques, Physique, Chimie (Classes de 9e AF et NS4)`);
  doc.text(`Date d'analyse : 12 novembre 2026`);
  doc.moveDown(1.5);

  doc.fontSize(13).text('1. CONSTAT PUBLIC DE L’ÉTABLISSEMENT');
  doc.moveDown(0.5);
  doc.fontSize(11).text(data.constat, { align: 'justify' });
  doc.moveDown(1.5);

  doc.fontSize(13).text('2. TROIS PISTES D’OPTIMISATION PÉDAGOGIQUE');
  doc.moveDown(0.5);
  data.pistes.forEach((piste) => {
    doc.fontSize(11).text(piste, { align: 'justify' });
    doc.moveDown(0.5);
  });
  doc.moveDown(1);

  doc.fontSize(13).text('3. PROCHAIN PAS RECOMMANDÉ');
  doc.moveDown(0.5);
  doc.fontSize(11).text("Nous proposons à la direction une séance de démonstration privée de 15 minutes afin de présenter l'espace pédagogique numérique Limanet et d'évaluer les modalités d'un déploiement adapté à l'établissement.", { align: 'justify' });

  doc.moveDown(2);
  doc.fontSize(9).text('Document généré par Zile Group (contact@zilegroup.com) — Analyse fondée sur les informations publiques disponibles.', { align: 'center' });

  doc.end();
});

// ---- Blog : article rendu HTML côté serveur (vraies balises meta dans le HTML
// initial, contrairement au reste du site vitrine en JS côté client — voir
// routes/blog.js). Monté AVANT express.static pour avoir priorité sur /blog.html. ----
app.get('/blog/:slug', ah(blogRoutes.renderPostPage));

// ---- Static sites ----
// En-têtes pensés pour qu'un CDN (Cloudflare, etc.) mis devant le site plus tard
// fonctionne bien sans aucun changement de code :
//   - HTML : no-cache (toujours revalidé) — les fichiers n'ont pas de nom versionné
//     (ex. style.css, pas style.a1b2c3.css), donc une page HTML qui resterait en
//     cache pourrait continuer à pointer vers une ancienne version après un déploiement.
//   - CSS/JS/images/fonts : cache public 1h — un compromis raisonnable sans build
//     à hash de fichiers ; si un jour un système de versionnement des noms de
//     fichiers est ajouté, ça peut passer à "public, max-age=31536000, immutable".
const staticOptions = {
  setHeaders(res, filePath) {
    res.setHeader('Cache-Control', filePath.endsWith('.html') ? 'no-cache' : 'public, max-age=3600');
  },
};
app.use('/', express.static(path.join(__dirname, '..', 'site'), staticOptions));
app.use('/app', express.static(path.join(__dirname, '..', 'webapp'), staticOptions));
app.use('/partner', express.static(path.join(__dirname, '..', 'partner'), staticOptions));
app.use(`/${ADMIN_PATH}`, express.static(path.join(__dirname, '..', 'admin'), staticOptions));

const PORT = process.env.PORT || 3000;
const workerTag = process.env.NODE_APP_INSTANCE ? ` (worker pid ${process.pid})` : '';

// Déclaré ici (portée module) pour que shutdown() plus bas puisse l'appeler —
// assigné à l'intérieur de l'IIFE async ci-dessous, après le montage de Mastra.
let server;

// Mastra (@mastra/*) est ESM-only — chargé par import() dynamique depuis ce fichier
// CommonJS (zéro build step ailleurs dans le projet). Démarrage toléré en échec :
// si pgvector n'est pas installé sur Postgres (CREATE EXTENSION vector), ou si
// Mastra échoue pour une autre raison, le RESTE du site doit continuer à
// fonctionner normalement — voir server/mastra/index.mjs.
//
// IMPORTANT : monté AVANT le fallback 404 et le gestionnaire d'erreur générique
// ci-dessous — Express exige que ses routes soient enregistrées avant eux (un
// gestionnaire d'erreur doit toujours être le DERNIER middleware). Comme ce montage
// est asynchrone (import() dynamique), tout le reste du bas de ce fichier est
// entré dans cette même IIFE pour respecter cet ordre.
let mastraInstance = null;
(async () => {
  try {
    const { mountMastra } = await import('./mastra/index.mjs');
    mastraInstance = await mountMastra(app);
  } catch (err) {
    console.warn('  ⚠️  Mastra non démarré (' + err.message + ') — le reste du serveur continue normalement.');
  }

  // ---- 404 fallback (site only — /app, /partner, l'admin sont des SPA, elles gèrent leur propre routage) ----
  app.use((req, res, next) => {
    if (req.path.startsWith('/app') || req.path.startsWith('/partner') || req.path.startsWith(`/${ADMIN_PATH}`) || req.path.startsWith('/api')) return next();
    res.status(404).sendFile(path.join(__dirname, '..', 'site', '404.html'));
  });
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const s = err.status || 500;
    res.status(s).json({ error: s === 413 ? 'payload_too_large' : 'server_error' });
  });

  server = app.listen(PORT, () => {
    console.log('');
    console.log(`  Zile Group — serveur local démarré${workerTag}`);
    console.log('  ────────────────────────────────────────');
    console.log(`  Site vitrine      → http://localhost:${PORT}/`);
    console.log(`  Espace Client     → http://localhost:${PORT}/app/`);
    console.log(`  Espace Partenaire → http://localhost:${PORT}/partner/`);
    console.log(`  Espace Admin      → http://localhost:${PORT}/${ADMIN_PATH}/  (chemin discret — pas de lien public vers cette URL)`);
    console.log('');
  });

  // Balayage quotidien du risque de désabonnement (voir lib/churnScheduler.js) —
  // détecte les clients qui FRANCHISSENT le seuil et fait rédiger un brouillon de
  // relance par l'agent Mastra Neuro-Closer (jamais envoyé automatiquement, voir
  // mastra/churnOutreach.mjs). setInterval simple plutôt qu'une dépendance cron :
  // une seule tâche récurrente, pas besoin de la syntaxe cron pour ça. Si Mastra
  // n'a pas démarré (pgvector absent...), le balayage tourne quand même — seule la
  // rédaction du brouillon est sautée (pas de mastraInstance), le calcul du score
  // et l'historique continuent de fonctionner.
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  async function runDailyChurnSweep() {
    try {
      const churnScheduler = require('./lib/churnScheduler');
      const discordHitl = require('./lib/discordHitl');
      let draftOutreachMessage = null;
      if (mastraInstance) {
        const { draftOutreachMessage: draft } = await import('./mastra/churnOutreach.mjs');
        draftOutreachMessage = (args) => draft(mastraInstance, args);
      }
      await churnScheduler.runChurnRiskSweep({
        draftOutreachMessage,
        notifyDraft: async ({ clientName, score, draft }) => {
          await discordHitl.sendDecisionConfirmation(
            process.env.DISCORD_CHURN_WEBHOOK,
            `⚠️ **Risque de désabonnement** — ${clientName} vient de franchir le seuil (score ${score}/100).\n\n` +
            `Brouillon de message proposé par l'agent :\n> ${draft}\n\n` +
            `À relire et envoyer toi-même depuis l'onglet admin "Risque de désabonnement".`
          );
        },
      });
    } catch (err) {
      console.warn('  ⚠️  Balayage du risque de désabonnement a échoué :', err.message);
    }
  }
  setTimeout(runDailyChurnSweep, 30 * 1000); // laisse le serveur finir de démarrer
  setInterval(runDailyChurnSweep, ONE_DAY_MS);

  // Balayage quotidien de la prospection B2B (cahier des charges : Pilier 2 "Pôle
  // Digital, Prospection B2B & CRM", Étape 3 "automatiser la prospection") — voir
  // lib/b2bProspectingScheduler.js, mastra/b2bProspecting.mjs. Portée budgétaire
  // DÉDIÉE (pas celle du Neuro-Closer natif ni de la relance désabonnement) : un
  // dépassement ici ne coupe pas les autres agents, et vice versa — voir
  // lib/budgetGuard.js. Discipline financière du cahier des charges (section 5) :
  // le coupe-circuit est vérifié AVANT chaque rédaction, pas une alerte après coup.
  const B2B_PROSPECTING_BUDGET_SCOPE = { type: 'agency', id: 'mastra-b2b-prospecting' };
  async function runDailyB2bProspectingSweep() {
    try {
      const b2bScheduler = require('./lib/b2bProspectingScheduler');
      const budgetGuard = require('./lib/budgetGuard');
      const discordHitl = require('./lib/discordHitl');
      const db = require('./db');
      let draftColdEmail = null;
      if (mastraInstance) {
        const { draftColdEmail: draft } = await import('./mastra/b2bProspecting.mjs');
        draftColdEmail = async (args) => {
          const budget = await budgetGuard.checkBudget(db, B2B_PROSPECTING_BUDGET_SCOPE.type, B2B_PROSPECTING_BUDGET_SCOPE.id);
          if (!budget.allowed) throw new Error('budget_exceeded');
          const result = await draft(mastraInstance, args);
          const usage = result.usage || {};
          await budgetGuard.recordSpend(db, {
            scopeType: B2B_PROSPECTING_BUDGET_SCOPE.type, scopeId: B2B_PROSPECTING_BUDGET_SCOPE.id,
            agent: 'mastra_b2b_prospecting', model: 'claude-sonnet-5',
            inputTokens: usage.promptTokens, outputTokens: usage.completionTokens,
          });
          return result;
        };
      }
      await b2bScheduler.runB2bProspectingSweep({
        draftColdEmail,
        notifyDraft: async ({ company, sequenceStep, subject }) => {
          await discordHitl.sendDecisionConfirmation(
            process.env.DISCORD_B2B_PROSPECTING_WEBHOOK,
            `📧 **Nouveau brouillon de cold-email** — ${company} (${sequenceStep > 1 ? `relance n°${sequenceStep}` : 'premier contact'}).\n` +
            `Objet : ${subject}\n\n` +
            `À relire et envoyer depuis l'onglet admin "Prospection B2B".`
          );
        },
      });
    } catch (err) {
      console.warn('  ⚠️  Balayage de la prospection B2B a échoué :', err.message);
    }
  }
  setTimeout(runDailyB2bProspectingSweep, 45 * 1000); // décalé du balayage désabonnement (30s) pour ne pas solliciter Mastra au même instant
  setInterval(runDailyB2bProspectingSweep, ONE_DAY_MS);

  // Balayage quotidien de la facturation récurrente (cahier des charges, section 1
  // "Modèle économique" : abonnements CRM/automatisation/gestion digitale) — voir
  // lib/subscriptionScheduler.js. Aucune dépendance Mastra/IA ici (facturation
  // mécanique, pas de brouillon à valider) — tourne même si Mastra n'a pas démarré.
  async function runDailySubscriptionBillingSweep() {
    try {
      const subscriptionScheduler = require('./lib/subscriptionScheduler');
      const discordHitl = require('./lib/discordHitl');
      await subscriptionScheduler.runSubscriptionBillingSweep({
        notifyInvoice: async ({ clientName, label, amount, code }) => {
          await discordHitl.sendDecisionConfirmation(
            process.env.DISCORD_SUBSCRIPTION_WEBHOOK,
            `🔁 **Facture d'abonnement générée** — ${clientName} (${label}) : ${code} — ${amount.toFixed(2)} $.\n` +
            `Visible dans l'onglet admin "Grand livre (factures)".`
          );
        },
      });
    } catch (err) {
      console.warn('  ⚠️  Balayage de la facturation récurrente a échoué :', err.message);
    }
  }
  setTimeout(runDailySubscriptionBillingSweep, 60 * 1000); // décalé des 2 autres balayages (30s/45s)
  setInterval(runDailySubscriptionBillingSweep, ONE_DAY_MS);

  // Balayage quotidien des comptes d'influenceurs IA (cahier des charges, Pilier 4
  // "Diffusion internationale via IA") — voir lib/influencerScheduler.js,
  // mastra/influencerContent.mjs. Même portée budgétaire dédiée que les autres
  // agents Mastra (voir lib/budgetGuard.js) pour qu'un dépassement ici ne coupe
  // pas le Neuro-Closer natif ni les autres balayages.
  const INFLUENCER_BUDGET_SCOPE = { type: 'agency', id: 'mastra-influencer-content' };
  async function runDailyInfluencerContentSweep() {
    try {
      const influencerScheduler = require('./lib/influencerScheduler');
      const budgetGuard = require('./lib/budgetGuard');
      const discordHitl = require('./lib/discordHitl');
      const db = require('./db');
      let draftInfluencerPost = null;
      if (mastraInstance) {
        const { draftInfluencerPost: draft } = await import('./mastra/influencerContent.mjs');
        draftInfluencerPost = async (args) => {
          const budget = await budgetGuard.checkBudget(db, INFLUENCER_BUDGET_SCOPE.type, INFLUENCER_BUDGET_SCOPE.id);
          if (!budget.allowed) throw new Error('budget_exceeded');
          const result = await draft(mastraInstance, args);
          const usage = result.usage || {};
          await budgetGuard.recordSpend(db, {
            scopeType: INFLUENCER_BUDGET_SCOPE.type, scopeId: INFLUENCER_BUDGET_SCOPE.id,
            agent: 'mastra_influencer_content', model: 'claude-sonnet-5',
            inputTokens: usage.promptTokens, outputTokens: usage.completionTokens,
          });
          return result;
        };
      }
      await influencerScheduler.runInfluencerContentSweep({
        draftInfluencerPost,
        notifyDraft: async ({ name, platform, postId }) => {
          await discordHitl.sendDecisionConfirmation(
            process.env.DISCORD_INFLUENCER_WEBHOOK,
            `🤖 **Nouveau brouillon d'influenceur IA** — ${name} (${platform}).\n` +
            `À relire et publier depuis l'onglet admin "Influenceurs IA" (id brouillon ${postId}).`
          );
        },
      });
    } catch (err) {
      console.warn('  ⚠️  Balayage des influenceurs IA a échoué :', err.message);
    }
  }
  setTimeout(runDailyInfluencerContentSweep, 75 * 1000); // décalé des 3 autres balayages (30s/45s/60s)
  setInterval(runDailyInfluencerContentSweep, ONE_DAY_MS);
})();

// Arrêt propre : laisse les requêtes en cours se terminer avant de fermer
// (important derrière un load balancer / orchestrateur qui redémarre les instances).
const { pool } = require('./db');
function shutdown(signal) {
  console.log(`\n  Signal ${signal} reçu, arrêt propre${workerTag}...`);
  server.close(() => {
    pool.end().then(() => process.exit(0)).catch(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref(); // filet de sécurité si une requête traîne
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = app;
