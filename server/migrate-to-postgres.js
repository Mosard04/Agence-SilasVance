// Importe server/empire.json (lowdb) vers PostgreSQL, selon le schéma de migrations/001_init.sql.
// Usage : DATABASE_URL doit être dans server/.env, puis : node migrate-to-postgres.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL manquant dans server/.env — voir le schéma dans migrations/001_init.sql pour la créer.');
  process.exit(1);
}

const EMPIRE_PATH = path.join(__dirname, 'empire.json');
if (!fs.existsSync(EMPIRE_PATH)) {
  console.error('empire.json introuvable — rien à migrer.');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(EMPIRE_PATH, 'utf8'));
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const toDate = v => (v ? new Date(v) : null);
const arr = v => (Array.isArray(v) ? v : []);

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const c of arr(data.clients)) {
      await client.query(
        'INSERT INTO clients (id, name, status) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING',
        [c.id, c.name, c.status]
      );
    }

    for (const u of arr(data.users)) {
      await client.query(
        `INSERT INTO users (id, email, password_hash, password_algo, name, client_id, token_version, failed_attempts, lock_until)
         VALUES ($1,$2,$3,'bcrypt',$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.password_hash, u.name, u.client_id, u.tokenVersion || 0, u.failedAttempts || 0, toDate(u.lockUntil)]
      );
    }

    for (const a of arr(data.admins)) {
      await client.query(
        `INSERT INTO admins (id, email, password_hash, password_algo, name, token_version, failed_attempts, lock_until,
                              totp_enabled, totp_secret_enc, totp_pending_enc, totp_last_step, recovery_hashes)
         VALUES ($1,$2,$3,'bcrypt',$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
        [a.id, a.email, a.password_hash, a.name, a.tokenVersion || 0, a.failedAttempts || 0, toDate(a.lockUntil),
         !!a.totpEnabled, a.totpSecretEnc || null, a.totpPendingEnc || null, a.totpLastStep || 0, arr(a.recoveryHashes)]
      );
    }

    for (const p of arr(data.partners)) {
      await client.query(
        `INSERT INTO partners (id, email, password_hash, password_algo, name, role, department, commission_rate, active,
                                token_version, failed_attempts, lock_until, type, niche, instagram, tiktok, followers,
                                points, tier, verified, public_opt_in, deposit_amount, deposit_status)
         VALUES ($1,$2,$3,'bcrypt',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.email, p.password_hash, p.name, p.role || '', p.department || '', p.commissionRate || 10, p.active !== false,
         p.tokenVersion || 0, p.failedAttempts || 0, toDate(p.lockUntil), p.type || 'partner', p.niche || null,
         p.instagram || null, p.tiktok || null, p.followers || null, p.points || 0, p.tier || null,
         !!p.verified, !!p.publicOptIn, p.depositAmount || null, p.depositStatus || null]
      );
    }

    for (const pr of arr(data.projects)) {
      await client.query(
        'INSERT INTO projects (id, client_id, name, branch, status, progress) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
        [pr.id, pr.client_id, pr.name, pr.branch, pr.status, pr.progress || 0]
      );
    }

    for (const d of arr(data.deliverables)) {
      await client.query(
        'INSERT INTO deliverables (id, project_id, name, status) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
        [d.id, d.project_id, d.name, d.status]
      );
    }

    for (const i of arr(data.invoices)) {
      await client.query(
        'INSERT INTO invoices (id, client_id, code, amount, currency, status, due_date) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
        [i.id, i.client_id, i.code, i.amount, i.currency, i.status, toDate(i.due_date)]
      );
    }

    for (const ci of arr(data.calendar_items)) {
      await client.query(
        'INSERT INTO calendar_items (id, client_id, date, content, status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING',
        [ci.id, ci.client_id, toDate(ci.date), ci.content, ci.status]
      );
    }

    for (const cs of arr(data.chatbot_stats)) {
      await client.query(
        'INSERT INTO chatbot_stats (client_id, handled, avg_reply, satisfaction) VALUES ($1,$2,$3,$4) ON CONFLICT (client_id) DO NOTHING',
        [cs.client_id, cs.handled || 0, cs.avg_reply || '—', cs.satisfaction || '—']
      );
    }

    for (const l of arr(data.leads)) {
      await client.query(
        `INSERT INTO leads (id, name, email, company, branch, message, status, ip_hash, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [l.id, l.name, l.email, l.company || '', l.branch || 'both', l.message, l.status || 'new', l.ipHash || '', toDate(l.created_at)]
      );
    }

    for (const a of arr(data.audits)) {
      await client.query(
        `INSERT INTO audits (id, company, website, challenge, revenue, wants_zoom, objection, email, audit_type, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
        [a.id, a.company, a.website || '', a.challenge || null, a.revenue, !!a.wantsZoom, a.objection || null, a.email, a.auditType, a.status || 'new', toDate(a.created_at)]
      );
    }

    for (const s of arr(data.stats)) {
      await client.query(
        `INSERT INTO stats (id, hours_destroyed, revenue_generated, errors_avoided, month) VALUES (1,$1,$2,$3,$4)
         ON CONFLICT (id) DO UPDATE SET hours_destroyed = EXCLUDED.hours_destroyed,
           revenue_generated = EXCLUDED.revenue_generated, errors_avoided = EXCLUDED.errors_avoided, month = EXCLUDED.month`,
        [s.hoursDestroyed || 0, s.revenueGenerated || 0, s.errorsAvoided || 0, s.month]
      );
    }

    for (const ce of arr(data.commission_events)) {
      await client.query(
        `INSERT INTO commission_events (id, partner_id, invoice_id, description, payout_status, paid_out_at)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [ce.id, ce.partnerId, ce.invoiceId, ce.description || '', ce.payoutStatus || 'not_paid', toDate(ce.paidOutAt)]
      );
    }

    for (const v of arr(data.videos)) {
      await client.query(
        `INSERT INTO videos (id, partner_id, partner_name, client, description, platform, filename, original_name, size, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
        [v.id, v.partnerId, v.partnerName, v.client || '', v.description || '', v.platform, v.filename, v.originalName, v.size || 0, v.status, toDate(v.createdAt)]
      );
    }

    for (const m of arr(data.missions)) {
      await client.query(
        `INSERT INTO missions (id, creator_id, client, type, description, agreed_amount, status, deliverable_url, points_awarded, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [m.id, m.creatorId, m.client, m.type, m.description || '', m.agreedAmount, m.status, m.deliverableUrl || '', !!m.pointsAwarded, toDate(m.created_at)]
      );
    }

    for (const ca of arr(data.creator_applications)) {
      await client.query(
        `INSERT INTO creator_applications (id, first_name, last_name, email, phone, instagram, tiktok, niche, followers,
                                            referred_by, public_opt_in, accepted_charter, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (id) DO NOTHING`,
        [ca.id, ca.firstName, ca.lastName, ca.email, ca.phone || '', ca.instagram || '', ca.tiktok || '', ca.niche,
         ca.followers || 0, ca.referredBy || '', !!ca.publicOptIn, ca.acceptedCharter !== false, ca.status || 'en_attente', toDate(ca.created_at)]
      );
    }

    for (const cr of arr(data.creators)) {
      await client.query(
        `INSERT INTO creators (id, email, password_hash, password_algo, name, handle, niche, platforms, country, plan,
                                marketing_consent, failed_attempts, lock_until, created_at)
         VALUES ($1,$2,$3,'bcrypt',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
        [cr.id, cr.email, cr.password_hash, cr.name, cr.handle || '', cr.niche || '', arr(cr.platforms), cr.country || '',
         cr.plan || 'free', !!cr.marketingConsent, cr.failedAttempts || 0, toDate(cr.lockUntil), toDate(cr.createdAt)]
      );
    }

    for (const sc of arr(data.creator_scripts)) {
      await client.query(
        `INSERT INTO creator_scripts (id, creator_id, niche, topic, hook_type, duration_sec, cta_type, text, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [sc.id, sc.creatorId, sc.niche || '', sc.topic || '', sc.hookType || null, sc.durationSec, sc.ctaType || null, sc.text, toDate(sc.createdAt)]
      );
    }

    for (const cs of arr(data.creator_scores)) {
      await client.query(
        `INSERT INTO creator_scores (id, creator_id, inputs, total, parts, verified, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [cs.id, cs.creatorId, JSON.stringify(cs.inputs), cs.total, JSON.stringify(cs.parts), !!cs.verified, toDate(cs.createdAt)]
      );
    }

    for (const em of arr(data.escrow_missions)) {
      await client.query(
        `INSERT INTO escrow_missions (id, title, amount, currency, brand_client_id, creator_id, status, deliverable_url,
                                       dispute_reason, provider_ref, created_at, funded_at, delivered_at, validated_at, released_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (id) DO NOTHING`,
        [em.id, em.title, em.amount, em.currency || 'USD', em.brandClientId || null, em.creatorId, em.status,
         em.deliverableUrl || null, em.disputeReason || null, em.providerRef || null, toDate(em.createdAt),
         toDate(em.fundedAt), toDate(em.deliveredAt), toDate(em.validatedAt), toDate(em.releasedAt)]
      );
    }

    for (const ee of arr(data.escrow_events)) {
      await client.query(
        'INSERT INTO escrow_events (id, escrow_id, type, actor_role, note, at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
        [ee.id, ee.escrowId, ee.type, ee.actorRole, ee.note || '', toDate(ee.at)]
      );
    }

    for (const s of arr(data.subscriptions)) {
      await client.query(
        'INSERT INTO subscriptions (id, creator_id, plan, status, started_at, provider_ref) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
        [s.id, s.creatorId, s.plan, s.status || 'pending_payment', toDate(s.startedAt), s.providerRef || null]
      );
    }

    for (const a of arr(data.assets)) {
      await client.query(
        `INSERT INTO assets (id, category, name, settings, tag, plan_required, file_url, license_verified, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [a.id, a.category, a.name, a.settings, a.tag || '', a.planRequired || 'free', a.fileUrl || null, !!a.licenseVerified, toDate(a.createdAt)]
      );
    }

    for (const tr of arr(data.trend_reports)) {
      await client.query(
        `INSERT INTO trend_reports (id, quarter, is_illustrative, published, items, created_at)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [tr.id, tr.quarter, tr.isIllustrative !== false, !!tr.published, JSON.stringify(tr.items), toDate(tr.createdAt)]
      );
    }

    // Resynchronise les séquences SERIAL avec le plus grand id importé (sinon la prochaine
    // INSERT sans id explicite entrerait en collision avec les lignes qu'on vient d'importer).
    const tables = ['clients', 'users', 'admins', 'partners', 'projects', 'deliverables', 'invoices', 'calendar_items',
      'leads', 'audits', 'commission_events', 'videos', 'missions', 'creator_applications', 'creators',
      'creator_scripts', 'creator_scores', 'escrow_missions', 'escrow_events', 'subscriptions', 'assets', 'trend_reports'];
    for (const t of tables) {
      await client.query(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 1))`);
    }

    await client.query('COMMIT');
    console.log('Migration terminée avec succès.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration annulée (rollback) :', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
