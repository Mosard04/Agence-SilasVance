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
const leadsRoutes = require('./routes/leads');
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
const vipEscalationMiddleware = require('./middleware/vipEscalation');
const { loginLimiter, formLimiter, generalLimiter } = require('./middleware/rateLimiters');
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

const app = express();
app.use(sec.forceHttps);
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1); // correct client IPs behind a reverse proxy (Nginx/Cloudflare) once deployed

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

app.use(express.json({ limit: '100kb' })); // caps payload size — blocks oversized-body abuse
app.use(cookieParser());
app.use('/api', sec.sameOrigin);
app.use('/api', generalLimiter);

// ---- Real API (auth, portal data, PDF invoices, contact leads, diagnostic audit, live counters) ----
app.use('/api/auth/login', loginLimiter);
app.use('/api/partner-auth/login', loginLimiter);
app.use('/api/admin-auth/login', loginLimiter);
app.use('/api/leads', formLimiter, vipEscalationMiddleware);
app.use('/api/audit', formLimiter, vipEscalationMiddleware);
app.use('/api/creator-applications', formLimiter);
app.use('/api/neuro-closer/start', formLimiter);
app.use('/api/creator-gatekeeper/start', formLimiter);
app.use('/api/hub/login', loginLimiter);
app.use('/api/hub', hubRoutes);
app.use('/api/admin-hub', hubAdminRoutes(requireAdmin));
app.use('/api/auth', authRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/partner-auth', partnerAuthRoutes);
app.use('/api/commissions', commissionsRoutes);
app.use('/api/admin-auth', adminAuthRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/videos', videosRoutes);
app.use('/api/creator-applications', creatorApplicationsRoutes);
app.use('/api/my-missions', creatorMissionsRoutes);
app.use('/api/creators', creatorsPublicRoutes);
app.use('/api/neuro-closer', neuroCloserRoutes);
app.use('/api/creator-gatekeeper', creatorGatekeeperRoutes);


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

// ---- Static sites ----
app.use('/', express.static(path.join(__dirname, '..', 'site')));
app.use('/app', express.static(path.join(__dirname, '..', 'webapp')));
app.use('/partner', express.static(path.join(__dirname, '..', 'partner')));
app.use('/admin', express.static(path.join(__dirname, '..', 'admin')));

// ---- 404 fallback (site only — /app, /partner, /admin are single-page apps, they handle their own routing) ----
app.use((req, res, next) => {
  if (req.path.startsWith('/app') || req.path.startsWith('/partner') || req.path.startsWith('/admin') || req.path.startsWith('/api')) return next();
  res.status(404).sendFile(path.join(__dirname, '..', 'site', '404.html'));
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const s = err.status || 500;
  res.status(s).json({ error: s === 413 ? 'payload_too_large' : 'server_error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('');
  console.log('  Zile Group — serveur local démarré');
  console.log('  ────────────────────────────────────────');
  console.log(`  Site vitrine      → http://localhost:${PORT}/`);
  console.log(`  Espace Client     → http://localhost:${PORT}/app/`);
  console.log(`  Espace Partenaire → http://localhost:${PORT}/partner/`);
  console.log(`  Espace Admin      → http://localhost:${PORT}/admin/`);
  console.log('');
});
