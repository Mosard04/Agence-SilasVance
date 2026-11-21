// server/create-partner.js
// Usage : node create-partner.js
// Crée un nouveau partenaire (closer, créateur, intégrateur...) avec son propre
// accès isolé à l'Espace Partenaire. Modifie les valeurs ci-dessous puis lance le script.

const db = require('./db');
const bcrypt = require('bcryptjs');

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

// ---- Modifie ces valeurs avant de lancer le script ----
const NEW_PARTNER = {
  email: 'nouveau.partenaire@exemple.com',
  password: 'mot-de-passe-temporaire',   // le partenaire pourra le changer plus tard (fonctionnalité à ajouter si besoin)
  name: 'Nom du partenaire',
  role: 'Closer régional',               // ex: "Closer régional", "Créateur de contenu", "Intégrateur No-Code"
  department: 'Ouest',                   // son département, si applicable
  commissionRate: 10,                    // en %
};
// --------------------------------------------------------

const existing = db.get('partners').find({ email: NEW_PARTNER.email }).value();
if (existing) {
  console.log('❌ Un partenaire avec cet email existe déjà (id =', existing.id, ')');
  process.exit(1);
}

const id = nextId('partners');
db.get('partners').push({
  id,
  email: NEW_PARTNER.email.toLowerCase().trim(),
  password_hash: bcrypt.hashSync(NEW_PARTNER.password, 10),
  name: NEW_PARTNER.name,
  role: NEW_PARTNER.role,
  department: NEW_PARTNER.department,
  commissionRate: NEW_PARTNER.commissionRate,
  active: true,
  failedAttempts: 0,
  lockUntil: null,
}).write();

console.log('✅ Partenaire créé — id =', id);
console.log('   Email :', NEW_PARTNER.email);
console.log('   Il peut se connecter sur /partner/ avec ce mot de passe temporaire.');
console.log('   Pense à le lui transmettre par un canal sécurisé (pas par email en clair).');
