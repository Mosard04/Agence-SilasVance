// server/create-partner.js
// Usage : node create-partner.js
// Crée un nouveau partenaire (closer, créateur, intégrateur...) avec son propre
// accès isolé à l'Espace Partenaire. Modifie les valeurs ci-dessous puis lance le script.
require('dotenv').config();
const db = require('./db');
const password = require('./lib/password');

// ---- Modifie ces valeurs avant de lancer le script ----
const NEW_PARTNER = {
  email: 'nouveau.partenaire@exemple.com',
  password: 'mot-de-passe-temporaire',   // le partenaire pourra le changer plus tard
  name: 'Nom du partenaire',
  role: 'Closer régional',               // ex: "Closer régional", "Créateur de contenu", "Intégrateur No-Code"
  department: 'Ouest',                   // son département, si applicable
  commissionRate: 10,                    // en %
};
// --------------------------------------------------------

async function main() {
  const email = NEW_PARTNER.email.toLowerCase().trim();
  const existing = (await db.query('SELECT id FROM partners WHERE email = $1', [email])).rows[0];
  if (existing) {
    console.log('❌ Un partenaire avec cet email existe déjà (id =', existing.id, ')');
    process.exit(1);
  }

  const { rows } = await db.query(
    `INSERT INTO partners (email, password_hash, password_algo, name, role, department, commission_rate, active, token_version)
     VALUES ($1,$2,'argon2',$3,$4,$5,$6,true,0) RETURNING id`,
    [email, await password.hash(NEW_PARTNER.password), NEW_PARTNER.name, NEW_PARTNER.role, NEW_PARTNER.department, NEW_PARTNER.commissionRate]
  );

  console.log('✅ Partenaire créé — id =', rows[0].id);
  console.log('   Email :', email);
  console.log('   Il peut se connecter sur /partner/ avec ce mot de passe temporaire.');
  console.log('   Pense à le lui transmettre par un canal sécurisé (pas par email en clair).');
  await db.pool.end();
}

main();
