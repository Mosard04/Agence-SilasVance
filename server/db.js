const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'empire.json');
const isNew = !fs.existsSync(DB_PATH);

const adapter = new FileSync(DB_PATH);
const db = low(adapter);

db.defaults({
  clients: [],
  users: [],
  projects: [],
  deliverables: [],
  invoices: [],
  calendar_items: [],
  chatbot_stats: [],
  leads: [],
  audits: [],
  stats: [],
  partners: [],
  commission_events: [],
  admins: [],
  videos: [],
  missions: [],
  creator_applications: [],

  // ---- Creator Hub (aimant créateurs) ----
  creators: [],         // comptes créateurs (inscription libre, gratuite)
  creator_scripts: [],  // scripts générés (sert aussi à limiter le plan gratuit)
  creator_scores: [],   // historique du Neuro-Score
  escrow_missions: [],  // missions à fonds bloqués (distinct de "missions" existant)
  escrow_events: [],    // journal d'audit de chaque étape d'une mission escrow
  subscriptions: [],    // micro-abonnements créateurs
  assets: [],           // bibliothèque d'assets (fiches de réglages + fichiers)
  trend_reports: [],    // rapports trimestriels de tendances
}).write();

// Seed the honest "counter band" numbers at zero — grows only with real delivered work.
if (db.get("stats").value().length === 0) {
  db.get("stats").push({
    id: 1,
    hoursDestroyed: 0,
    revenueGenerated: 0,
    errorsAvoided: 0,
    month: new Date().toISOString().slice(0, 7),
  }).write();
}

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

if (isNew) {
  console.log('→ Première exécution : création de empire.json avec les données de démonstration...');
  seed();
  console.log('→ Base de données initialisée.');
}

function seed() {
  const clientId = nextId('clients');
  db.get('clients').push({ id: clientId, name: 'Boutique Lakay', status: 'active' }).write();

  const passwordHash = bcrypt.hashSync('demo123', 10);
  db.get('users').push({
    id: nextId('users'), email: 'client@demo.com', password_hash: passwordHash,
    name: 'Nadège Pierre', client_id: clientId,
  }).write();

  const p1 = nextId('projects');
  db.get('projects').push({
    id: p1, client_id: clientId, name: 'Campagne Meta & TikTok Ads — Lancement',
    branch: 'marketing', status: 'in_progress', progress: 65,
  }).write();
  [
    ['Audit de marché', 'done'],
    ['Stratégie de campagne', 'done'],
    ['Création des visuels (x8)', 'review'],
    ['Lancement campagne', 'todo'],
  ].forEach(([name, status]) => {
    db.get('deliverables').push({ id: nextId('deliverables'), project_id: p1, name, status }).write();
  });

  const p2 = nextId('projects');
  db.get('projects').push({
    id: p2, client_id: clientId, name: 'Chatbot WhatsApp IA — Configuration',
    branch: 'automation', status: 'delivered', progress: 100,
  }).write();
  [
    ['Scénario Make.com', 'done'],
    ['System Prompt bilingue', 'done'],
    ['Connexion CRM Airtable', 'done'],
    ['Test 7 jours', 'done'],
  ].forEach(([name, status]) => {
    db.get('deliverables').push({ id: nextId('deliverables'), project_id: p2, name, status }).write();
  });

  db.get('invoices').push({
    id: nextId('invoices'), client_id: clientId, code: 'INV-2026-014',
    amount: 450, currency: 'USD', status: 'paid', due_date: '2026-07-01',
  }).write();
  db.get('invoices').push({
    id: nextId('invoices'), client_id: clientId, code: 'INV-2026-015',
    amount: 450, currency: 'USD', status: 'pending', due_date: '2026-08-01',
  }).write();

  db.get('calendar_items').push({
    id: nextId('calendar_items'), client_id: clientId, date: '2026-08-04',
    content: 'Reel produit — nouvelle collection', status: 'scheduled',
  }).write();
  db.get('calendar_items').push({
    id: nextId('calendar_items'), client_id: clientId, date: '2026-08-07',
    content: 'Story témoignage client', status: 'scheduled',
  }).write();
  db.get('calendar_items').push({
    id: nextId('calendar_items'), client_id: clientId, date: '2026-08-11',
    content: 'Vidéo behind-the-scenes atelier', status: 'draft',
  }).write();

  db.get('chatbot_stats').push({
    client_id: clientId, handled: 812, avg_reply: '0:47', satisfaction: '94%',
  }).write();

  // ---- Partner / commission demo data ----
  const partnerId = nextId('partners');
  db.get('partners').push({
    id: partnerId,
    email: 'partenaire@demo.com',
    password_hash: bcrypt.hashSync('demo123', 10),
    name: 'Jean Baptiste',
    role: 'Closer régional',
    department: 'Ouest',
    commissionRate: 10, // %
    active: true,
    failedAttempts: 0,
    lockUntil: null,
  }).write();

  // Commission tied to the invoice that's already paid by the client → payout is "due".
  db.get('commission_events').push({
    id: nextId('commission_events'),
    partnerId,
    invoiceId: 1, // INV-2026-014, paid, 450 USD
    description: 'Signature client — Boutique Lakay',
    payoutStatus: 'not_paid',
  }).write();

  // Commission tied to the invoice the client hasn't paid yet → still "pending".
  db.get('commission_events').push({
    id: nextId('commission_events'),
    partnerId,
    invoiceId: 2, // INV-2026-015, pending, 450 USD
    description: 'Renouvellement mensuel — Boutique Lakay',
    payoutStatus: 'not_paid',
  }).write();

  // ---- Admin (owner) account ----
  db.get('admins').push({
    id: nextId('admins'),
    email: 'admin@zilegroup.com',
    password_hash: bcrypt.hashSync('ChangeMoiVite123', 10),
    name: 'Fondateur',
    failedAttempts: 0,
    lockUntil: null,
  }).write();
}

/* =====================================================================
   CREATOR HUB — données de départ (idempotent)
   S'exécute à chaque démarrage mais n'ajoute que ce qui manque, donc
   fonctionne aussi sur un empire.json existant (pas besoin de reset).
   ===================================================================== */
function seedCreatorHub() {
  // Bibliothèque d'assets : fiches de réglages (les fichiers réels s'ajoutent via l'admin)
  if (db.get('assets').value().length === 0) {
    [
      ['subtitles', 'Style Impact', 'Majuscules grasses, 1 mot à la fois, contour noir 6 px, mot clé en jaune.', 'Court / TikTok', 'free'],
      ['subtitles', 'Style Karaoké', '2 lignes, mot actif surligné, police arrondie, fond semi-transparent.', 'Tuto / Reels', 'free'],
      ['subtitles', 'Style Sobre', 'Blanc 90 %, ombre douce, bas de l’écran à 15 % de marge.', 'Interview', 'free'],
      ['editing', 'Template Hook 3 s', 'Zoom 110 % sur 0,3 s, texte d’accroche plein écran, coupure sèche à 2,8 s.', 'Tous formats', 'crea'],
      ['editing', 'Template Avant / Après', 'Écran partagé vertical, barre de transition au centre, compteur de jours.', 'Transformation', 'crea'],
      ['editing', 'Template Liste 5 points', 'Compteur en coin, 1 point toutes les 6 s, rappel visuel au point 5.', 'Éducatif', 'crea'],
      ['audio', 'Pack ambiance calme', 'Nappes douces à −24 dB sous la voix. Licence commerciale à vérifier avant ajout du fichier.', 'Voix off', 'crea'],
      ['audio', 'Pack énergie', 'Rythmes 110-120 BPM pour les transitions. Licence commerciale à vérifier avant ajout du fichier.', 'Dynamique', 'crea'],
    ].forEach(([category, name, settings, tag, planRequired]) => {
      db.get('assets').push({
        id: nextId('assets'), category, name, settings, tag, planRequired,
        fileUrl: null,            // à renseigner quand un vrai fichier est déposé
        licenseVerified: false,   // passe à true uniquement après vérification de la licence
        createdAt: new Date().toISOString(),
      }).write();
    });
  }

  // Rapport trimestriel : modèle illustratif, à remplacer par de vraies observations
  if (db.get('trend_reports').value().length === 0) {
    db.get('trend_reports').push({
      id: nextId('trend_reports'),
      quarter: '2026-Q4',
      isIllustrative: true,   // le front affiche un avertissement tant que c'est true
      published: false,
      items: [
        { label: 'Vidéo verticale 20-40 s avec accroche textuelle', strength: 78, direction: 'up' },
        { label: 'Formats « J’ai testé pendant 30 jours »', strength: 64, direction: 'up' },
        { label: 'Carrousels éducatifs enregistrables', strength: 58, direction: 'flat' },
        { label: 'Lives courts avec questions-réponses', strength: 47, direction: 'up' },
        { label: 'Danses et sons viraux purs', strength: 31, direction: 'down' },
      ],
      createdAt: new Date().toISOString(),
    }).write();
  }

  // Compte créateur de démonstration
  if (!db.get('creators').find({ email: 'creator@demo.com' }).value()) {
    db.get('creators').push({
      id: nextId('creators'),
      email: 'creator@demo.com',
      password_hash: bcrypt.hashSync('demo123', 10),
      name: 'Créateur Démo',
      handle: '@createur.demo',
      niche: 'business',
      platforms: ['instagram', 'tiktok'],
      country: 'HT',
      plan: 'free',
      marketingConsent: false,
      failedAttempts: 0,
      lockUntil: null,
      createdAt: new Date().toISOString(),
    }).write();
  }
}
seedCreatorHub();

/* =====================================================================
   Modèles de référence (documentation des formes de données)

   creators:        { id, email, password_hash, name, handle, niche, platforms[], country,
                      plan: 'free'|'crea'|'pro', marketingConsent, failedAttempts, lockUntil, createdAt }
   creator_scripts: { id, creatorId, niche, topic, hookType, durationSec, ctaType, text, createdAt }
   creator_scores:  { id, creatorId, inputs{fol,views,likes,comm,shares,ret,freq}, total, parts[],
                      verified: false, createdAt }
   escrow_missions: { id, title, amount, currency, brandClientId, creatorId,
                      status: 'published'|'funded'|'delivered'|'validated'|'released'|'disputed'|'cancelled',
                      deliverableUrl, disputeReason, providerRef,   // providerRef = id de transaction chez
                      createdAt, fundedAt, deliveredAt, validatedAt, releasedAt }  // le prestataire de paiement agréé
   escrow_events:   { id, escrowId, type, actorRole: 'brand'|'creator'|'admin'|'system', note, at }
   subscriptions:   { id, creatorId, plan, status: 'active'|'cancelled'|'past_due', startedAt, providerRef }
   ===================================================================== */

db.nextId = nextId; // exposé pour que les routes réutilisent la même fonction

module.exports = db;