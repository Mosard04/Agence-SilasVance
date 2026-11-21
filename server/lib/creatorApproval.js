const db = require('../db');
const password = require('./password');

const TIER_THRESHOLD = 50; // points pour passer Créateur Élite

// Crée un partenaire 'creator' à partir d'une candidature. Réutilisé par l'approbation
// manuelle admin (routes/admin.js) ET l'auto-approbation du Gatekeeper IA (routes/creatorGatekeeper.js) —
// une seule implémentation, pour que les deux chemins restent toujours en phase.
async function approveCreatorApplication(app, { passwordPlain, commissionRate = 70, depositAmount = 500 }) {
  const email = String(app.email).toLowerCase().trim();
  if ((await db.query('SELECT id FROM partners WHERE email = $1', [email])).rows[0]) {
    throw Object.assign(new Error('email_taken'), { code: 'email_taken' });
  }
  const passwordHash = await password.hash(passwordPlain);

  return db.run(async client => {
    const { rows } = await client.query(
      `INSERT INTO partners (email, password_hash, password_algo, name, role, department, commission_rate, active, token_version,
                              type, niche, instagram, tiktok, followers, points, tier, verified, public_opt_in, deposit_amount, deposit_status)
       VALUES ($1,$2,'argon2',$3,'Créateur / Influenceur','',$4,true,0,
               'creator',$5,$6,$7,$8,0,'Créateur Validé',true,$9,$10,'en_attente') RETURNING id`,
      [email, passwordHash, `${app.first_name} ${app.last_name}`.trim(), commissionRate,
       app.niche, app.instagram, app.tiktok, app.followers, app.public_opt_in === true, depositAmount]
    );
    const partnerId = rows[0].id;
    await client.query("UPDATE creator_applications SET status = 'approuve' WHERE id = $1", [app.id]);

    // Bonus de parrainage, si un parrain existant et actif est mentionné (jamais d'auto-parrainage).
    let referralBonus = null;
    const referredBy = String(app.referred_by || '').toLowerCase().trim();
    if (referredBy && referredBy !== email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(referredBy)) {
      const referrer = (await client.query("SELECT * FROM partners WHERE email = $1 AND type = 'creator'", [referredBy])).rows[0];
      if (referrer && referrer.active) {
        const newPoints = (referrer.points || 0) + 15;
        const tier = newPoints >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
        await client.query('UPDATE partners SET points = $2, tier = $3 WHERE id = $1', [referrer.id, newPoints, tier]);
        referralBonus = { referrerId: referrer.id, referrerName: referrer.name, newPoints };
      }
    }
    return { partnerId, referralBonus };
  });
}

module.exports = { approveCreatorApplication };
