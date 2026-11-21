require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const path = require('path');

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
const { loginLimiter, formLimiter, generalLimiter } = require('./middleware/rateLimiters');

// ---- Fail loudly if the JWT secret was never changed from the placeholder ----
// A default/guessable secret means anyone could forge a valid login session.
const DEFAULT_SECRET = 'dev-secret-change-me-before-deploying';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_SECRET) {
  console.warn('');
  console.warn('  ⚠️  ATTENTION SÉCURITÉ : JWT_SECRET n\'est pas configuré (ou utilise la valeur par défaut).');
  console.warn('     Copie server/.env.example en server/.env et mets une vraie valeur secrète');
  console.warn('     AVANT toute mise en ligne réelle. En local pour tester, ce n\'est pas bloquant.');
  console.warn('');
}

const app = express();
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
app.use('/api', generalLimiter);

// ---- Real API (auth, portal data, PDF invoices, contact leads, diagnostic audit, live counters) ----
app.use('/api/auth/login', loginLimiter);
app.use('/api/partner-auth/login', loginLimiter);
app.use('/api/admin-auth/login', loginLimiter);
app.use('/api/leads', formLimiter);
app.use('/api/audit', formLimiter);
app.use('/api/creator-applications', formLimiter);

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('');
  console.log('  Zile Group — serveur local démarré');
  console.log('  ────────────────────────────────────────');
  console.log(`  Site vitrine     → http://localhost:${PORT}/`);
  console.log(`  Espace Client    → http://localhost:${PORT}/app/`);
  console.log(`  Espace Partenaire → http://localhost:${PORT}/partner/`);
  console.log(`  Espace Admin     → http://localhost:${PORT}/admin/`);
  console.log('');
});
