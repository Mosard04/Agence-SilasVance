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

module.exports = db;
