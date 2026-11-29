const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const crypto = require('crypto');
const db = require('../db');
const password = require('../lib/password');
const ah = require('../lib/asyncRoute');
const { approveCreatorApplication } = require('../lib/creatorApproval');
const funnelAnalytics = require('../lib/funnelAnalytics');
const metaAds = require('../lib/metaAds');
const adFatigue = require('../lib/adFatigue');
const secretsStore = require('../lib/secretsStore');
const discordHitl = require('../lib/discordHitl');
const budgetGuard = require('../lib/budgetGuard');
const sectorBlueprints = require('../lib/sectorBlueprints');
const accountingExport = require('../lib/accountingExport');
const { hashKey } = require('../middleware/agencyAuth');
const churnRisk = require('../lib/churnRisk');
const mailer = require('../lib/mailer');
const invoiceContracts = require('../lib/invoiceContracts');
const metaPublishing = require('../lib/metaPublishing');
const { requireAdminAuth } = require('../middleware/adminAuth');
const { requireRole } = require('../middleware/rbac');
const { videoPath } = require('./videos');
const sec = require('../middleware/security');
const auditChain = require('../lib/auditChain');
const ragIngest = require('../lib/ragIngest');
const embeddings = require('../lib/embeddings');

const router = express.Router();
router.use(sec.noStore);
router.use(requireAdminAuth); // every route below requires an admin session
// Les routes de LECTURE (GET) restent ouvertes aux deux rôles — un admin 'support'
// doit pouvoir consulter le tableau de bord. Chaque route d'ÉCRITURE (POST) qui
// modifie des données sensibles (clients, partenaires, commissions, candidatures,
// compteurs publics, missions) exige explicitement 'super_admin' ci-dessous.
const superAdminOnly = requireRole('super_admin');

const TIER_THRESHOLD = 50; // points pour passer Créateur Élite

/* ---------- Validation : tout ce qui vient du navigateur est converti et borné ---------- */
const str = (v, n) => String(v == null ? '' : Array.isArray(v) ? v[0] : v).trim().slice(0, n);
const mail = v => { if (typeof v !== 'string') return null; const e = str(v, 254).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; };
const idOf = v => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const money = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= (max || 1e7) ? Math.round(n * 100) / 100 : null; };
// Taux de commission : si fourni, doit être entre 0 et 100 (avant : n'importe quel nombre, même 5000 ou -20).
const rate = (v, def) => { if (v == null || v === '') return def; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null; };
const pwProblem = (pw, email) => sec.weakPassword(String(pw == null ? '' : pw), email);
// Journal d'audit : qui a fait quoi (une ligne JSON, sans mot de passe).
const audit = (req, action, extra) => sec.log('admin_action', req, Object.assign({ admin: req.admin && req.admin.aid, action }, extra || {}));

// ---- Overview ----
router.get('/overview', ah(async (req, res) => {
  const [leads, audits, clients, partners, invoices] = await Promise.all([
    db.query('SELECT count(*) FROM leads'),
    db.query('SELECT count(*) FROM audits'),
    db.query('SELECT count(*) FROM clients'),
    db.query('SELECT count(*) FROM partners'),
    db.query('SELECT status, amount FROM invoices'),
  ]);
  const inv = invoices.rows;
  res.json({
    leads: +leads.rows[0].count,
    audits: +audits.rows[0].count,
    clients: +clients.rows[0].count,
    partners: +partners.rows[0].count,
    invoicesPaid: inv.filter(i => i.status === 'paid').length,
    invoicesPending: inv.filter(i => i.status !== 'paid').length,
    revenuePaid: inv.filter(i => i.status === 'paid').reduce((s, i) => s + Number(i.amount), 0),
  });
}));

// ---- Détecteur de goulots d'étranglement ----
// Repère, sur les deux entonnoirs instrumentés (Neuro-Closer commercial, Gatekeeper
// Créateurs Élite), l'étape où le taux de conversion est le plus faible — et si ce
// goulot s'aggrave par rapport à la période précédente de même durée.
async function countFunnelStage(sql, params) {
  return +(await db.query(sql, params)).rows[0].count;
}

async function neuroCloserFunnel(start, end) {
  const [started, qualified, leads, booked] = await Promise.all([
    countFunnelStage("SELECT count(*) FROM neuro_closer_sessions WHERE created_at >= $1 AND created_at < $2", [start, end]),
    countFunnelStage("SELECT count(*) FROM neuro_closer_sessions WHERE status = 'qualified' AND created_at >= $1 AND created_at < $2", [start, end]),
    countFunnelStage("SELECT count(*) FROM leads WHERE source = 'neuro_closer' AND created_at >= $1 AND created_at < $2", [start, end]),
    countFunnelStage(
      `SELECT count(*) FROM appointment_slots s JOIN leads l ON l.id = s.lead_id
       WHERE s.status = 'booked' AND l.source = 'neuro_closer' AND s.booked_at >= $1 AND s.booked_at < $2`,
      [start, end]
    ),
  ]);
  return funnelAnalytics.computeFunnel([
    { name: 'sessions_demarrees', count: started },
    { name: 'sessions_qualifiees', count: qualified },
    { name: 'leads_captures', count: leads },
    { name: 'rdv_reserves', count: booked },
  ]);
}

async function gatekeeperFunnel(start, end) {
  const [started, submitted, approved] = await Promise.all([
    countFunnelStage("SELECT count(*) FROM creator_gatekeeper_sessions WHERE created_at >= $1 AND created_at < $2", [start, end]),
    countFunnelStage("SELECT count(*) FROM creator_applications WHERE created_at >= $1 AND created_at < $2", [start, end]),
    countFunnelStage(
      "SELECT count(*) FROM creator_applications WHERE created_at >= $1 AND created_at < $2 AND (status = 'approuve' OR auto_decision IN ('approuve_auto', 'approuve_hitl'))",
      [start, end]
    ),
  ]);
  return funnelAnalytics.computeFunnel([
    { name: 'entretiens_demarres', count: started },
    { name: 'candidatures_soumises', count: submitted },
    { name: 'candidatures_approuvees', count: approved },
  ]);
}

router.get('/bottlenecks', ah(async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const now = new Date();
  const periodStart = new Date(now - days * 86400000);
  const previousStart = new Date(now - 2 * days * 86400000);

  const [ncCurrent, ncPrevious, gkCurrent, gkPrevious] = await Promise.all([
    neuroCloserFunnel(periodStart, now),
    neuroCloserFunnel(previousStart, periodStart),
    gatekeeperFunnel(periodStart, now),
    gatekeeperFunnel(previousStart, periodStart),
  ]);

  res.json({
    days,
    funnels: {
      neuro_closer: { ...ncCurrent, transitions: funnelAnalytics.compareTrend(ncCurrent, ncPrevious) },
      gatekeeper: { ...gkCurrent, transitions: funnelAnalytics.compareTrend(gkCurrent, gkPrevious) },
    },
  });
}));

// ---- Fatigue publicitaire (Meta Ads) ----
// Connexion MANUELLE pour l'instant : le vrai flux OAuth "Se connecter avec Facebook"
// demande l'App Review de Meta (permission ads_read hors de ta propre équipe) + la
// Vérification d'Entreprise — voir le bloc de commentaires dans server/.env.example.
// En attendant, l'admin colle ici l'identifiant du compte pub + un token généré à la
// main dans Meta Business Manager. Le token est chiffré (vault_secrets), jamais stocké
// en clair ni renvoyé au navigateur.
router.get('/client-ad-accounts', ah(async (req, res) => {
  const { rows } = await db.query(
    `SELECT caa.id, caa.client_id AS "clientId", c.name AS "clientName", caa.platform,
            caa.ad_account_id AS "adAccountId", caa.label, caa.status, caa.created_at AS "createdAt"
     FROM client_ad_accounts caa JOIN clients c ON c.id = caa.client_id
     ORDER BY caa.created_at DESC`
  );
  res.json(rows);
}));

router.post('/client-ad-accounts', superAdminOnly, ah(async (req, res) => {
  const clientId = idOf(req.body.clientId);
  const adAccountId = str(req.body.adAccountId, 64);
  const accessToken = str(req.body.accessToken, 2000);
  const label = str(req.body.label, 200);
  if (!clientId || !adAccountId || !accessToken) return res.status(400).json({ error: 'missing_fields' });
  if (!(await db.query('SELECT id FROM clients WHERE id = $1', [clientId])).rows[0]) return res.status(404).json({ error: 'client_not_found' });

  let row;
  try {
    const { rows } = await db.query(
      "INSERT INTO client_ad_accounts (client_id, platform, ad_account_id, label) VALUES ($1, 'meta', $2, $3) RETURNING id",
      [clientId, adAccountId, label]
    );
    row = rows[0];
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'already_connected' });
    throw e;
  }
  await secretsStore.set(`meta_ads_token:${row.id}`, accessToken);
  audit(req, 'client_ad_account_connected', { clientId, adAccountId });
  res.status(201).json({ ok: true, id: row.id });
}));

router.post('/client-ad-accounts/:id/revoke', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query("UPDATE client_ad_accounts SET status = 'revoked' WHERE id = $1 AND status = 'active'", [id]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  await secretsStore.remove(`meta_ads_token:${id}`);
  audit(req, 'client_ad_account_revoked', { id });
  res.json({ ok: true });
}));

router.get('/client-ad-accounts/:id/fatigue', ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));

  const { rows } = await db.query('SELECT * FROM client_ad_accounts WHERE id = $1', [id]);
  const account = rows[0];
  if (!account) return res.status(404).json({ error: 'not_found' });
  if (account.status !== 'active') return res.status(409).json({ error: 'revoked' });

  const token = await secretsStore.get(`meta_ads_token:${id}`);
  if (!token) return res.status(409).json({ error: 'no_token' });

  try {
    const insightRows = await metaAds.fetchDailyCampaignInsights(account.ad_account_id, token, days);
    const campaigns = metaAds.groupByCampaign(insightRows).map(c => ({
      campaignId: c.campaignId,
      campaignName: c.campaignName,
      series: c.series,
      ...adFatigue.detectFatigue(c.series),
    }));
    res.json({ days, campaigns });
  } catch (err) {
    if (err instanceof metaAds.MetaApiError) return res.status(502).json({ error: 'meta_api_error', message: err.message, code: err.code });
    throw err;
  }
}));

// ---- Actions sur un compte publicitaire (pause, reprise, budget) ----
// JAMAIS exécutées directement ici : chaque demande part en attente d'approbation
// humaine par Discord (voir server/routes/adActions.js pour le lien cliqué qui
// exécute réellement l'appel à l'API Meta). Écrire dans un compte client sans ce
// détour serait le genre d'erreur qui dépense du vrai argent à sa place.
router.get('/client-ad-accounts/:id/campaigns', ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });

  const { rows } = await db.query('SELECT * FROM client_ad_accounts WHERE id = $1', [id]);
  const account = rows[0];
  if (!account) return res.status(404).json({ error: 'not_found' });
  if (account.status !== 'active') return res.status(409).json({ error: 'revoked' });

  const token = await secretsStore.get(`meta_ads_token:${id}`);
  if (!token) return res.status(409).json({ error: 'no_token' });

  try {
    const campaigns = await metaAds.fetchCampaignStructure(account.ad_account_id, token);
    res.json({ campaigns });
  } catch (err) {
    if (err instanceof metaAds.MetaApiError) return res.status(502).json({ error: 'meta_api_error', message: err.message, code: err.code });
    throw err;
  }
}));

router.post('/ad-action-requests', superAdminOnly, ah(async (req, res) => {
  const clientAdAccountId = idOf(req.body.clientAdAccountId);
  const actionType = str(req.body.actionType, 32);
  const entityLevel = str(req.body.entityLevel, 16);
  const entityId = str(req.body.entityId, 64);
  const entityName = str(req.body.entityName, 200);
  const dailyBudgetCents = req.body.dailyBudgetCents != null ? Math.round(Number(req.body.dailyBudgetCents)) : null;

  if (!clientAdAccountId || !entityId) return res.status(400).json({ error: 'missing_fields' });
  if (!['pause', 'resume', 'set_daily_budget'].includes(actionType)) return res.status(400).json({ error: 'invalid_action_type' });
  if (!['campaign', 'adset', 'ad'].includes(entityLevel)) return res.status(400).json({ error: 'invalid_entity_level' });
  if (actionType === 'set_daily_budget' && (!Number.isFinite(dailyBudgetCents) || dailyBudgetCents <= 0)) {
    return res.status(400).json({ error: 'invalid_budget' });
  }
  const account = (await db.query('SELECT id FROM client_ad_accounts WHERE id = $1 AND status = $2', [clientAdAccountId, 'active'])).rows[0];
  if (!account) return res.status(404).json({ error: 'account_not_found' });

  const payload = actionType === 'set_daily_budget' ? { dailyBudgetCents } : {};
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48h — une action d'argent réel ne doit pas traîner indéfiniment

  const { rows } = await db.query(
    `INSERT INTO ad_action_requests
       (client_ad_account_id, action_type, entity_level, entity_id, entity_name, payload, requested_by, decision_token, decision_token_expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [clientAdAccountId, actionType, entityLevel, entityId, entityName, JSON.stringify(payload), String((req.admin && req.admin.aid) || ''), token, expiresAt]
  );
  const id = rows[0].id;

  const base = (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const actionLabel = actionType === 'pause' ? 'Mettre en pause' : actionType === 'resume' ? 'Reprendre' : `Changer le budget quotidien à ${(dailyBudgetCents / 100).toFixed(2)} $`;
  const summary = `${actionLabel}\nCible : ${entityName || entityId} (${entityLevel})`;
  await discordHitl.sendAdActionApproval(process.env.DISCORD_AD_ACTIONS_WEBHOOK, {
    summary,
    approveUrl: `${base}/api/ad-actions/decide/${id}?token=${token}&decision=approve`,
    rejectUrl: `${base}/api/ad-actions/decide/${id}?token=${token}&decision=reject`,
  });
  audit(req, 'ad_action_requested', { id, actionType, entityLevel, entityId });
  res.status(201).json({ ok: true, id });
}));

router.get('/ad-action-requests', ah(async (req, res) => {
  const clientAdAccountId = idOf(req.query.clientAdAccountId);
  const where = clientAdAccountId ? 'WHERE client_ad_account_id = $1' : '';
  const { rows } = await db.query(
    `SELECT id, client_ad_account_id AS "clientAdAccountId", action_type AS "actionType", entity_level AS "entityLevel",
            entity_name AS "entityName", payload, status, requested_by AS "requestedBy", error_message AS "errorMessage",
            created_at AS "createdAt", decided_at AS "decidedAt"
     FROM ad_action_requests ${where} ORDER BY created_at DESC LIMIT 50`,
    clientAdAccountId ? [clientAdAccountId] : []
  );
  res.json(rows);
}));

// ---- Leads ----
// Dédoublonnage automatique (voir lib/leadDedup.js) : un même email qui revient
// n'apparaît plus comme plusieurs fiches séparées — une seule ligne "canonique" par
// personne, avec chaque passage (occurrence) listé dessous pour garder tout
// l'historique (chaque message, chaque date, chaque source) sans rien perdre.
router.get('/leads', ah(async (req, res) => {
  const canonical = (await db.query('SELECT * FROM leads WHERE duplicate_of_id IS NULL ORDER BY created_at DESC')).rows;
  const duplicates = (await db.query('SELECT * FROM leads WHERE duplicate_of_id IS NOT NULL ORDER BY created_at ASC')).rows;
  const occurrencesByCanonicalId = new Map();
  for (const d of duplicates) {
    if (!occurrencesByCanonicalId.has(d.duplicate_of_id)) occurrencesByCanonicalId.set(d.duplicate_of_id, []);
    occurrencesByCanonicalId.get(d.duplicate_of_id).push(d);
  }
  const rows = canonical.map(lead => {
    const occurrences = occurrencesByCanonicalId.get(lead.id) || [];
    const allTouchpoints = [lead, ...occurrences];
    const lastSeenAt = allTouchpoints.reduce((latest, t) => (t.created_at > latest ? t.created_at : latest), lead.created_at);
    return { ...lead, occurrenceCount: allTouchpoints.length, lastSeenAt, history: occurrences };
  });
  res.json(rows);
}));

// ---- Audits (Audit Boomerang submissions) ----
router.get('/audits', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM audits ORDER BY created_at DESC')).rows);
}));

// ---- Agences locataires (isolation multi-tenant Mastra — voir migrations/020_mastra_multitenant.sql,
// server/mastra/, server/middleware/agencyAuth.js). La clé API en clair n'est RETOURNÉE
// qu'une seule fois (création ou rotation) — seul son hash SHA-256 est conservé, jamais
// la clé elle-même (même principe que les mots de passe temporaires ailleurs dans ce projet).
router.get('/agencies', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT a.id, a.name, a.created_at AS "createdAt", a.last_used_at AS "lastUsedAt", count(c.id) AS "clientCount"
     FROM agencies a LEFT JOIN clients c ON c.agency_id = a.id
     GROUP BY a.id ORDER BY a.created_at ASC`
  )).rows;
  res.json(rows);
}));

router.post('/agencies', superAdminOnly, ah(async (req, res) => {
  const name = str(req.body.name, 120);
  if (!name) return res.status(400).json({ error: 'missing_fields' });
  if ((await db.query('SELECT id FROM agencies WHERE name = $1', [name])).rows[0]) {
    return res.status(409).json({ error: 'name_taken' });
  }
  const apiKey = crypto.randomBytes(24).toString('base64url');
  const { rows } = await db.query(
    'INSERT INTO agencies (name, api_key_hash) VALUES ($1,$2) RETURNING id',
    [name, hashKey(apiKey)]
  );
  audit(req, 'agency_created', { agencyId: rows[0].id, name });
  res.status(201).json({ ok: true, id: rows[0].id, apiKey });
}));

router.post('/agencies/:id/rotate-key', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  if (!(await db.query('SELECT id FROM agencies WHERE id = $1', [id])).rows[0]) {
    return res.status(404).json({ error: 'not_found' });
  }
  const apiKey = crypto.randomBytes(24).toString('base64url');
  await db.query('UPDATE agencies SET api_key_hash = $2 WHERE id = $1', [id, hashKey(apiKey)]);
  audit(req, 'agency_key_rotated', { agencyId: id });
  res.json({ ok: true, apiKey });
}));

// ---- Clients ----
router.get('/clients', ah(async (req, res) => {
  const clients = (await db.query('SELECT * FROM clients')).rows;
  const rows = await Promise.all(clients.map(async c => {
    const user = (await db.query('SELECT email FROM users WHERE client_id = $1', [c.id])).rows[0];
    const invoices = (await db.query('SELECT amount FROM invoices WHERE client_id = $1', [c.id])).rows;
    return {
      id: c.id, name: c.name, status: c.status,
      loginEmail: user ? user.email : null,
      totalInvoiced: invoices.reduce((s, i) => s + Number(i.amount), 0),
    };
  }));
  res.json(rows);
}));

router.post('/clients', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const companyName = str(b.companyName, 120), contactName = str(b.contactName, 80), email = mail(b.email);
  if (!companyName || !contactName || !email || !b.password) return res.status(400).json({ error: 'missing_fields' });
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  if ((await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0]) return res.status(409).json({ error: 'email_taken' });

  // agency_id est NOT NULL (voir migrations/020_mastra_multitenant.sql) — par défaut
  // l'agence bootstrap "Zile Group" (elle-même, pas une agence locataire tierce) si
  // l'admin n'en choisit pas une explicitement dans le formulaire.
  let agencyId = idOf(b.agencyId);
  if (!agencyId) {
    const bootstrap = (await db.query("SELECT id FROM agencies WHERE name = 'Zile Group'")).rows[0];
    agencyId = bootstrap ? bootstrap.id : null;
  }
  if (!agencyId) return res.status(400).json({ error: 'no_agency' });

  const clientId = await db.run(async client => {
    const { rows } = await client.query('INSERT INTO clients (name, status, agency_id) VALUES ($1, $2, $3) RETURNING id', [companyName, 'active', agencyId]);
    const id = rows[0].id;
    await client.query(
      'INSERT INTO users (email, password_hash, password_algo, name, client_id, token_version) VALUES ($1,$2,$3,$4,$5,0)',
      [email, await password.hash(b.password), 'argon2', contactName, id]
    );
    await client.query("INSERT INTO chatbot_stats (client_id, handled, avg_reply, satisfaction) VALUES ($1,0,'—','—')", [id]);
    return id;
  });

  audit(req, 'client_created', { clientId });
  res.status(201).json({ ok: true, clientId });
}));

// ---- Blueprints sectoriels 1-clic (voir lib/sectorBlueprints.js) ----
// Jusqu'ici il n'existait AUCUNE route pour créer un projet/livrable/rendez-vous de
// calendrier pour un client, même manuellement (routes/portal.js ne fait que lire) —
// ceci est la première façon de remplir un portail client fraîchement créé, via un
// plan de départ standard par secteur plutôt qu'un formulaire vide à remplir à la main.
router.get('/sector-blueprints', ah(async (req, res) => {
  res.json(sectorBlueprints.listSectors());
}));

router.post('/clients/:id/apply-blueprint', superAdminOnly, ah(async (req, res) => {
  const clientId = idOf(req.params.id);
  const sector = str(req.body.sector, 40);
  if (!clientId) return res.status(400).json({ error: 'invalid_client' });
  const blueprint = sectorBlueprints.getBlueprint(sector);
  if (!blueprint) return res.status(400).json({ error: 'unknown_sector' });
  if (!(await db.query('SELECT id FROM clients WHERE id = $1', [clientId])).rows[0]) {
    return res.status(404).json({ error: 'client_not_found' });
  }

  const summary = await db.run(async tx => {
    let projectsCreated = 0, deliverablesCreated = 0;
    for (const proj of blueprint.projects) {
      const { rows } = await tx.query(
        'INSERT INTO projects (client_id, name, branch, status, progress) VALUES ($1,$2,$3,$4,0) RETURNING id',
        [clientId, proj.name, proj.branch, proj.status]
      );
      projectsCreated++;
      for (const name of proj.deliverables) {
        await tx.query('INSERT INTO deliverables (project_id, name, status) VALUES ($1,$2,$3)', [rows[0].id, name, 'todo']);
        deliverablesCreated++;
      }
    }
    for (const item of blueprint.calendarItems) {
      const date = new Date(Date.now() + item.daysFromNow * 86400000).toISOString().slice(0, 10);
      await tx.query('INSERT INTO calendar_items (client_id, date, content, status) VALUES ($1,$2,$3,$4)', [clientId, date, item.content, 'scheduled']);
    }
    return { projectsCreated, deliverablesCreated, calendarItemsCreated: blueprint.calendarItems.length };
  });

  audit(req, 'sector_blueprint_applied', { clientId, sector, ...summary });
  res.status(201).json({ ok: true, ...summary });
}));

// ---- Risque de désabonnement client (voir lib/churnRisk.js) ----
// Trois signaux réellement disponibles dans le schéma actuel (facture en retard,
// aucun projet actif, aucun rendez-vous à venir) — pas un historique de tendance,
// qui n'existe pas encore pour ces tables. Chaque facteur déclenché est montré à
// l'admin, pas juste un chiffre opaque.
router.get('/churn-risk', ah(async (req, res) => {
  const clients = (await db.query("SELECT id, name FROM clients WHERE status = 'active'")).rows;
  const rows = await Promise.all(clients.map(async c => {
    const [invoices, projects, calendarItems, chatbotStatsRows, history] = await Promise.all([
      db.query('SELECT status, due_date FROM invoices WHERE client_id = $1', [c.id]),
      db.query('SELECT progress FROM projects WHERE client_id = $1', [c.id]),
      db.query('SELECT date FROM calendar_items WHERE client_id = $1', [c.id]),
      db.query('SELECT satisfaction FROM chatbot_stats WHERE client_id = $1', [c.id]),
      db.query('SELECT score, snapshot_date FROM client_risk_history WHERE client_id = $1 ORDER BY snapshot_date DESC LIMIT 30', [c.id]),
    ]);
    const result = churnRisk.computeChurnRisk({
      invoices: invoices.rows,
      projects: projects.rows,
      calendarItems: calendarItems.rows,
      chatbotStats: chatbotStatsRows.rows[0] || { satisfaction: '—' },
    });
    const trend = churnRisk.computeTrend(history.rows);
    return { id: c.id, name: c.name, ...result, trend, historyDays: history.rows.length };
  }));
  rows.sort((a, b) => b.score - a.score);
  res.json(rows);
}));

// ---- Brouillons de relance proposés par l'agent Mastra (voir lib/churnScheduler.js,
// mastra/churnOutreach.mjs) — jamais envoyés automatiquement, juste marqués
// "envoyé" ou "ignoré" une fois relus/traités à la main par l'admin.
router.get('/churn-outreach', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT o.id, o.client_id AS "clientId", c.name AS "clientName", o.trigger_score AS "triggerScore",
            o.draft_message AS "draftMessage", o.status, o.created_at AS "createdAt"
     FROM client_outreach_log o JOIN clients c ON c.id = o.client_id
     ORDER BY o.created_at DESC LIMIT 100`
  )).rows;
  res.json(rows);
}));

router.post('/churn-outreach/:id/mark-sent', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query(
    "UPDATE client_outreach_log SET status = 'sent', decided_at = now() WHERE id = $1 AND status = 'pending_review'",
    [id]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found_or_already_decided' });
  audit(req, 'churn_outreach_marked_sent', { outreachId: id });
  res.json({ ok: true });
}));

router.post('/churn-outreach/:id/dismiss', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query(
    "UPDATE client_outreach_log SET status = 'dismissed', decided_at = now() WHERE id = $1 AND status = 'pending_review'",
    [id]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found_or_already_decided' });
  audit(req, 'churn_outreach_dismissed', { outreachId: id });
  res.json({ ok: true });
}));

// ---- Prospection B2B par cold-email (cahier des charges : Pilier 2 "Pôle
// Digital, Prospection B2B & CRM") — voir lib/b2bProspectingScheduler.js,
// mastra/b2bProspecting.mjs, lib/mailer.js. Statuts : new -> contacted -> replied
// -> meeting -> won/lost (transitions manuelles par l'admin, pas de détection
// automatique de réponse — aucune boîte de réception IMAP branchée).
const B2B_PROSPECT_STATUSES = ['new', 'contacted', 'replied', 'meeting', 'won', 'lost'];

router.get('/b2b-prospects', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT p.id, p.company_name AS "companyName", p.contact_name AS "contactName", p.email,
            p.sector, p.country, p.status, p.notes, p.created_at AS "createdAt",
            (SELECT count(*) FROM b2b_outreach_log o WHERE o.prospect_id = p.id AND o.status = 'sent') AS "emailsSent",
            (SELECT max(o.sent_at) FROM b2b_outreach_log o WHERE o.prospect_id = p.id AND o.status = 'sent') AS "lastSentAt"
     FROM b2b_prospects p ORDER BY p.created_at DESC`
  )).rows;
  res.json(rows);
}));

router.post('/b2b-prospects', superAdminOnly, ah(async (req, res) => {
  const companyName = str(req.body.companyName, 200);
  const email = mail(req.body.email);
  if (!companyName || !email) return res.status(400).json({ error: 'missing_fields' });
  const contactName = str(req.body.contactName, 150);
  const sector = str(req.body.sector, 100);
  const country = str(req.body.country, 100);
  const notes = str(req.body.notes, 2000);

  const { rows: agencyRows } = await db.query("SELECT id FROM agencies WHERE name = 'Zile Group'");
  if (!agencyRows[0]) return res.status(500).json({ error: 'no_bootstrap_agency' });

  try {
    const { rows } = await db.query(
      `INSERT INTO b2b_prospects (agency_id, company_name, contact_name, email, sector, country, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [agencyRows[0].id, companyName, contactName, email, sector, country, notes]
    );
    audit(req, 'b2b_prospect_created', { prospectId: rows[0].id, companyName });
    res.status(201).json({ ok: true, id: rows[0].id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'email_already_tracked' });
    throw err;
  }
}));

router.patch('/b2b-prospects/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const fields = [];
  const values = [];
  if (req.body.status !== undefined) {
    if (!B2B_PROSPECT_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'invalid_status' });
    fields.push(`status = $${fields.length + 1}`); values.push(req.body.status);
  }
  if (req.body.notes !== undefined) {
    fields.push(`notes = $${fields.length + 1}`); values.push(str(req.body.notes, 2000));
  }
  if (!fields.length) return res.status(400).json({ error: 'nothing_to_update' });
  values.push(id);
  const { rowCount } = await db.query(`UPDATE b2b_prospects SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'b2b_prospect_updated', { prospectId: id, fields: Object.keys(req.body) });
  res.json({ ok: true });
}));

router.delete('/b2b-prospects/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query('DELETE FROM b2b_prospects WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'b2b_prospect_deleted', { prospectId: id });
  res.json({ ok: true });
}));

router.get('/b2b-outreach', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT o.id, o.prospect_id AS "prospectId", p.company_name AS "companyName", p.email,
            o.sequence_step AS "sequenceStep", o.subject, o.draft_body AS "draftBody",
            o.status, o.error, o.created_at AS "createdAt"
     FROM b2b_outreach_log o JOIN b2b_prospects p ON p.id = o.prospect_id
     ORDER BY o.created_at DESC LIMIT 100`
  )).rows;
  res.json(rows);
}));

// Seule route de ce fichier qui ENVOIE réellement quelque chose à un tiers (voir
// lib/mailer.js) — tout le reste du projet ne fait que proposer des brouillons à
// copier/coller. Si SMTP_HOST n'est pas configuré, échoue proprement (503) : le
// brouillon reste visible, l'admin peut toujours copier/coller manuellement.
router.post('/b2b-outreach/:id/send', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const draft = (await db.query(
    `SELECT o.id, o.subject, o.draft_body, o.prospect_id, p.email, p.status AS "prospectStatus"
     FROM b2b_outreach_log o JOIN b2b_prospects p ON p.id = o.prospect_id
     WHERE o.id = $1 AND o.status = 'pending_review'`,
    [id]
  )).rows[0];
  if (!draft) return res.status(404).json({ error: 'not_found_or_already_decided' });

  if (!mailer.isConfigured()) return res.status(503).json({ error: 'smtp_not_configured' });
  const result = await mailer.sendEmail({ to: draft.email, subject: draft.subject, text: draft.draft_body });
  if (!result.sent) {
    await db.query("UPDATE b2b_outreach_log SET status = 'failed', error = $2, decided_at = now() WHERE id = $1", [id, result.reason]);
    return res.status(502).json({ error: 'send_failed', reason: result.reason });
  }

  await db.query("UPDATE b2b_outreach_log SET status = 'sent', sent_at = now(), decided_at = now() WHERE id = $1", [id]);
  if (draft.prospectStatus === 'new') {
    await db.query("UPDATE b2b_prospects SET status = 'contacted' WHERE id = $1", [draft.prospect_id]);
  }
  audit(req, 'b2b_outreach_sent', { outreachId: id, prospectId: draft.prospect_id });
  res.json({ ok: true });
}));

router.post('/b2b-outreach/:id/dismiss', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query(
    "UPDATE b2b_outreach_log SET status = 'dismissed', decided_at = now() WHERE id = $1 AND status = 'pending_review'",
    [id]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found_or_already_decided' });
  audit(req, 'b2b_outreach_dismissed', { outreachId: id });
  res.json({ ok: true });
}));

// ---- Partners ----
router.get('/partners', ah(async (req, res) => {
  const partners = (await db.query('SELECT * FROM partners')).rows;
  const rows = await Promise.all(partners.map(async p => {
    const events = (await db.query('SELECT id FROM commission_events WHERE partner_id = $1', [p.id])).rows;
    return { id: p.id, name: p.name, email: p.email, role: p.role, department: p.department, commissionRate: Number(p.commission_rate), active: p.active, commissionCount: events.length };
  }));
  res.json(rows);
}));

router.post('/partners', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 80), role = str(b.role, 80), email = mail(b.email);
  if (!name || !email || !b.password || !role) return res.status(400).json({ error: 'missing_fields' });
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  const commissionRate = rate(b.commissionRate, 10);
  if (commissionRate === null) return res.status(400).json({ error: 'invalid_rate', message: 'Le taux de commission doit être entre 0 et 100.' });
  if ((await db.query('SELECT id FROM partners WHERE email = $1', [email])).rows[0]) return res.status(409).json({ error: 'email_taken' });

  const { rows } = await db.query(
    `INSERT INTO partners (email, password_hash, password_algo, name, role, department, commission_rate, active, token_version)
     VALUES ($1,$2,'argon2',$3,$4,$5,$6,true,0) RETURNING id`,
    [email, await password.hash(b.password), name, role, str(b.department, 80), commissionRate]
  );
  const id = rows[0].id;

  audit(req, 'partner_created', { partnerId: id, commissionRate });
  res.status(201).json({ ok: true, id });
}));

// Désactiver / réactiver un partenaire. La désactivation coupe ses sessions immédiatement.
router.post('/partners/:id/active', superAdminOnly, ah(async (req, res) => {
  const p = (await db.query('SELECT * FROM partners WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!p) return res.status(404).json({ error: 'not_found' });
  const active = (req.body || {}).active === true;
  if (active) await db.query('UPDATE partners SET active = true WHERE id = $1', [p.id]);
  else await db.query('UPDATE partners SET active = false, token_version = token_version + 1 WHERE id = $1', [p.id]);
  audit(req, 'partner_active', { partnerId: p.id, active });
  res.json({ ok: true, active });
}));

// Réinitialiser le mot de passe d'un partenaire (mot de passe temporaire que tu lui transmets).
router.post('/partners/:id/password', superAdminOnly, ah(async (req, res) => {
  const p = (await db.query('SELECT * FROM partners WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!p) return res.status(404).json({ error: 'not_found' });
  const weak = pwProblem((req.body || {}).password, p.email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  await db.query(
    'UPDATE partners SET password_hash = $2, password_algo = $3, token_version = token_version + 1, failed_attempts = 0, lock_until = NULL WHERE id = $1',
    [p.id, await password.hash(req.body.password), 'argon2']
  );
  audit(req, 'partner_password_reset', { partnerId: p.id });
  res.json({ ok: true });
}));

// ---- Répertoire de freelances par spécialisation (cahier des charges, Pilier 3
// "Agence-Réseau" : pigistes spécialisés mobilisés à la demande sur des appels
// d'offres techniques — médical, juridique, tech, traduction... — sans masse
// salariale fixe). Table séparée de "partners" (voir migrations/025, le
// commentaire y explique pourquoi) : pas de commission, pas de compte de
// connexion — juste un carnet d'adresses interne que l'admin consulte.
const FREELANCER_AVAILABILITY = ['disponible', 'occupe', 'indisponible'];
const FREELANCER_RATE_UNITS = ['heure', 'jour', 'projet'];

router.get('/freelancers', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT id, name, email, specialization, languages, rate_usd AS "rateUsd", rate_unit AS "rateUnit",
            availability, notes, status, created_at AS "createdAt"
     FROM freelancers ORDER BY created_at DESC`
  )).rows;
  res.json(rows.map(r => ({ ...r, rateUsd: r.rateUsd === null ? null : Number(r.rateUsd) })));
}));

router.post('/freelancers', superAdminOnly, ah(async (req, res) => {
  const name = str(req.body.name, 150);
  const email = mail(req.body.email);
  const specialization = str(req.body.specialization, 150);
  if (!name || !email || !specialization) return res.status(400).json({ error: 'missing_fields' });
  const languages = str(req.body.languages, 200);
  const rateUsd = req.body.rateUsd === '' || req.body.rateUsd == null ? null : money(req.body.rateUsd, 1e6);
  if (req.body.rateUsd !== '' && req.body.rateUsd != null && rateUsd === null) return res.status(400).json({ error: 'invalid_rate' });
  const rateUnit = FREELANCER_RATE_UNITS.includes(req.body.rateUnit) ? req.body.rateUnit : 'projet';
  const notes = str(req.body.notes, 2000);

  const { rows: agencyRows } = await db.query("SELECT id FROM agencies WHERE name = 'Zile Group'");
  if (!agencyRows[0]) return res.status(500).json({ error: 'no_bootstrap_agency' });

  try {
    const { rows } = await db.query(
      `INSERT INTO freelancers (agency_id, name, email, specialization, languages, rate_usd, rate_unit, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [agencyRows[0].id, name, email, specialization, languages, rateUsd, rateUnit, notes]
    );
    audit(req, 'freelancer_created', { freelancerId: rows[0].id, specialization });
    res.status(201).json({ ok: true, id: rows[0].id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'email_already_tracked' });
    throw err;
  }
}));

router.patch('/freelancers/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const fields = [];
  const values = [];
  if (req.body.availability !== undefined) {
    if (!FREELANCER_AVAILABILITY.includes(req.body.availability)) return res.status(400).json({ error: 'invalid_availability' });
    fields.push(`availability = $${fields.length + 1}`); values.push(req.body.availability);
  }
  if (req.body.status !== undefined) {
    if (!['active', 'inactive'].includes(req.body.status)) return res.status(400).json({ error: 'invalid_status' });
    fields.push(`status = $${fields.length + 1}`); values.push(req.body.status);
  }
  if (req.body.notes !== undefined) {
    fields.push(`notes = $${fields.length + 1}`); values.push(str(req.body.notes, 2000));
  }
  if (!fields.length) return res.status(400).json({ error: 'nothing_to_update' });
  values.push(id);
  const { rowCount } = await db.query(`UPDATE freelancers SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'freelancer_updated', { freelancerId: id, fields: Object.keys(req.body) });
  res.json({ ok: true });
}));

router.delete('/freelancers/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query('DELETE FROM freelancers WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'freelancer_deleted', { freelancerId: id });
  res.json({ ok: true });
}));

// ---- Invoices (needed to link a commission to a real invoice) ----
router.get('/invoices', ah(async (req, res) => {
  const invoices = (await db.query('SELECT * FROM invoices ORDER BY due_date DESC NULLS LAST')).rows;
  const rows = await Promise.all(invoices.map(async i => {
    const client = (await db.query('SELECT name FROM clients WHERE id = $1', [i.client_id])).rows[0];
    return {
      id: i.id, code: i.code, client: client ? client.name : '—', amount: Number(i.amount), currency: i.currency, status: i.status,
      dueDate: i.due_date,
      adBudgetUsd: i.ad_budget_usd === null ? null : Number(i.ad_budget_usd),
      agencyFeeUsd: i.agency_fee_usd === null ? null : Number(i.agency_fee_usd),
      kind: i.kind, depositPct: i.deposit_pct, contractTotalUsd: i.contract_total_usd === null ? null : Number(i.contract_total_usd),
      linkedInvoiceId: i.linked_invoice_id, paidAt: i.paid_at,
      paymentProvider: i.payment_provider, paymentUrl: i.payment_url,
    };
  }));
  res.json(rows);
}));

// Génère le prochain code "INV-ANNÉE-NNN" en cherchant le plus grand numéro déjà
// utilisé CETTE année (pas un simple count() — un code supprimé ne doit jamais
// être réutilisé par une facture différente).
const nextInvoiceCode = () => invoiceContracts.nextInvoiceCode(db);

// ---- Création d'un nouveau contrat client (cahier des charges, section 5 :
// "Exiger systématiquement un acompte de 40% à 50% à la signature de chaque
// contrat") — TOUJOURS une paire de 2 factures liées (acompte + solde), jamais
// une facture unique : ce n'est pas une option, c'est la seule route qui crée un
// nouveau contrat. Avant cette route, aucune facture ne pouvait être créée depuis
// l'admin (uniquement les données de démo).
router.post('/invoices', superAdminOnly, ah(async (req, res) => {
  const clientId = idOf(req.body.clientId);
  if (!clientId) return res.status(400).json({ error: 'invalid_client' });
  if (!(await db.query('SELECT id FROM clients WHERE id = $1', [clientId])).rows[0]) {
    return res.status(404).json({ error: 'client_not_found' });
  }
  const totalAmount = money(req.body.totalAmount, 1e7);
  if (!totalAmount) return res.status(400).json({ error: 'invalid_total_amount' });
  const depositPct = Number(req.body.depositPct);
  const balanceDueDate = str(req.body.balanceDueDate, 20);
  if (!balanceDueDate || Number.isNaN(Date.parse(balanceDueDate))) return res.status(400).json({ error: 'invalid_balance_due_date' });
  const currency = ['USD', 'HTG'].includes(req.body.currency) ? req.body.currency : 'USD';

  let split;
  try {
    split = invoiceContracts.computeDepositSplit(totalAmount, depositPct);
  } catch (err) {
    return res.status(400).json({ error: err.code || 'invalid_deposit_pct' });
  }

  const today = new Date().toISOString().slice(0, 10);
  const depositCode = await nextInvoiceCode();
  const { rows: depositRows } = await db.query(
    `INSERT INTO invoices (client_id, code, amount, currency, status, due_date, kind, deposit_pct, contract_total_usd)
     VALUES ($1,$2,$3,$4,'pending',$5,'deposit',$6,$7) RETURNING id`,
    [clientId, depositCode, split.depositAmount, currency, today, depositPct, totalAmount]
  );
  const depositId = depositRows[0].id;

  const balanceCode = await nextInvoiceCode();
  const { rows: balanceRows } = await db.query(
    `INSERT INTO invoices (client_id, code, amount, currency, status, due_date, kind, deposit_pct, contract_total_usd, linked_invoice_id)
     VALUES ($1,$2,$3,$4,'pending',$5,'balance',$6,$7,$8) RETURNING id`,
    [clientId, balanceCode, split.balanceAmount, currency, balanceDueDate, depositPct, totalAmount, depositId]
  );
  const balanceId = balanceRows[0].id;

  await db.query('UPDATE invoices SET linked_invoice_id = $2 WHERE id = $1', [depositId, balanceId]);

  audit(req, 'invoice_contract_created', { clientId, totalAmount, depositPct, depositId, balanceId });
  res.status(201).json({
    ok: true,
    deposit: { id: depositId, code: depositCode, amount: split.depositAmount },
    balance: { id: balanceId, code: balanceCode, amount: split.balanceAmount },
  });
}));

router.post('/invoices/:id/mark-paid', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query(
    "UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1 AND status != 'paid'",
    [id]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found_or_already_paid' });
  audit(req, 'invoice_marked_paid', { invoiceId: id });
  res.json({ ok: true });
}));

// ---- Abonnements récurrents (cahier des charges, section 1 "Modèle
// économique" : CRM/automatisation/gestion digitale) — voir
// lib/subscriptionScheduler.js pour le balayage quotidien qui génère les
// factures. Table "client_subscriptions", pas "subscriptions" (déjà prise par
// les abonnements des créateurs du Hub, voir migrations/027).
const SUBSCRIPTION_CYCLES = ['mensuel', 'trimestriel', 'annuel'];

router.get('/subscriptions', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT s.id, s.client_id AS "clientId", c.name AS "clientName", s.label, s.amount_usd AS "amountUsd",
            s.currency, s.billing_cycle AS "billingCycle", s.status, s.next_billing_date AS "nextBillingDate",
            s.started_at AS "startedAt", s.last_invoice_id AS "lastInvoiceId"
     FROM client_subscriptions s JOIN clients c ON c.id = s.client_id
     ORDER BY s.started_at DESC`
  )).rows;
  res.json(rows.map(r => ({ ...r, amountUsd: Number(r.amountUsd) })));
}));

router.post('/subscriptions', superAdminOnly, ah(async (req, res) => {
  const clientId = idOf(req.body.clientId);
  if (!clientId) return res.status(400).json({ error: 'invalid_client' });
  if (!(await db.query('SELECT id FROM clients WHERE id = $1', [clientId])).rows[0]) {
    return res.status(404).json({ error: 'client_not_found' });
  }
  const label = str(req.body.label, 150);
  if (!label) return res.status(400).json({ error: 'missing_label' });
  const amountUsd = money(req.body.amountUsd, 1e6);
  if (!amountUsd) return res.status(400).json({ error: 'invalid_amount' });
  const billingCycle = SUBSCRIPTION_CYCLES.includes(req.body.billingCycle) ? req.body.billingCycle : 'mensuel';
  const currency = ['USD', 'HTG'].includes(req.body.currency) ? req.body.currency : 'USD';
  // Premier cycle facturé immédiatement (démarre "aujourd'hui"), pas dans 30 jours —
  // cohérent avec la logique d'acompte à la signature : le premier paiement récurrent
  // n'attend pas un cycle complet pour arriver.
  const { rows } = await db.query(
    `INSERT INTO client_subscriptions (client_id, label, amount_usd, currency, billing_cycle, next_billing_date)
     VALUES ($1,$2,$3,$4,$5,CURRENT_DATE) RETURNING id`,
    [clientId, label, amountUsd, currency, billingCycle]
  );
  audit(req, 'subscription_created', { subscriptionId: rows[0].id, clientId, amountUsd, billingCycle });
  res.status(201).json({ ok: true, id: rows[0].id });
}));

router.patch('/subscriptions/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  if (!['active', 'paused', 'cancelled'].includes(req.body.status)) return res.status(400).json({ error: 'invalid_status' });
  const cancelledAt = req.body.status === 'cancelled' ? ', cancelled_at = now()' : '';
  const { rowCount } = await db.query(
    `UPDATE client_subscriptions SET status = $2${cancelledAt} WHERE id = $1`,
    [id, req.body.status]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'subscription_status_changed', { subscriptionId: id, status: req.body.status });
  res.json({ ok: true });
}));

// ---- Alliances B2B ponctuelles avec d'autres agences (cahier des charges,
// Pilier 3 "Agence-Réseau" : "alliances ponctuelles avec d'autres agences ou
// studios... pour soumissionner ensemble sur de grands projets
// multisectoriels") — répertoire d'agences partenaires (alliance_agencies) +
// suivi des dossiers d'appel d'offres communs (joint_bids), liés en many-to-many
// (joint_bid_allies) puisqu'un dossier peut nécessiter plusieurs expertises
// alliées à la fois.
const ALLIANCE_RELATIONSHIP_STATUSES = ['prospection', 'actif', 'inactif'];
const JOINT_BID_STATUSES = ['identifie', 'en_preparation', 'soumis', 'gagne', 'perdu'];

router.get('/alliance-agencies', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT id, agency_name AS "agencyName", contact_name AS "contactName", email, country, expertise,
            relationship_status AS "relationshipStatus", notes, created_at AS "createdAt"
     FROM alliance_agencies ORDER BY created_at DESC`
  )).rows;
  res.json(rows);
}));

router.post('/alliance-agencies', superAdminOnly, ah(async (req, res) => {
  const agencyName = str(req.body.agencyName, 200);
  const email = mail(req.body.email);
  const expertise = str(req.body.expertise, 200);
  if (!agencyName || !email || !expertise) return res.status(400).json({ error: 'missing_fields' });
  const contactName = str(req.body.contactName, 150);
  const country = str(req.body.country, 100);
  const notes = str(req.body.notes, 2000);

  try {
    const { rows } = await db.query(
      `INSERT INTO alliance_agencies (agency_name, contact_name, email, country, expertise, notes)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [agencyName, contactName, email, country, expertise, notes]
    );
    audit(req, 'alliance_agency_created', { allianceAgencyId: rows[0].id, agencyName });
    res.status(201).json({ ok: true, id: rows[0].id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'email_already_tracked' });
    throw err;
  }
}));

router.patch('/alliance-agencies/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const fields = [];
  const values = [];
  if (req.body.relationshipStatus !== undefined) {
    if (!ALLIANCE_RELATIONSHIP_STATUSES.includes(req.body.relationshipStatus)) return res.status(400).json({ error: 'invalid_status' });
    fields.push(`relationship_status = $${fields.length + 1}`); values.push(req.body.relationshipStatus);
  }
  if (req.body.notes !== undefined) {
    fields.push(`notes = $${fields.length + 1}`); values.push(str(req.body.notes, 2000));
  }
  if (!fields.length) return res.status(400).json({ error: 'nothing_to_update' });
  values.push(id);
  const { rowCount } = await db.query(`UPDATE alliance_agencies SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'alliance_agency_updated', { allianceAgencyId: id, fields: Object.keys(req.body) });
  res.json({ ok: true });
}));

router.delete('/alliance-agencies/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query('DELETE FROM alliance_agencies WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'alliance_agency_deleted', { allianceAgencyId: id });
  res.json({ ok: true });
}));

router.get('/joint-bids', ah(async (req, res) => {
  const bids = (await db.query(
    `SELECT id, title, sector, client_name AS "clientName", description, deadline, status, created_at AS "createdAt"
     FROM joint_bids ORDER BY created_at DESC`
  )).rows;
  const allies = (await db.query(
    `SELECT jba.joint_bid_id AS "jointBidId", aa.id, aa.agency_name AS "agencyName"
     FROM joint_bid_allies jba JOIN alliance_agencies aa ON aa.id = jba.alliance_agency_id`
  )).rows;
  res.json(bids.map(b => ({ ...b, allies: allies.filter(a => a.jointBidId === b.id).map(a => ({ id: a.id, agencyName: a.agencyName })) })));
}));

router.post('/joint-bids', superAdminOnly, ah(async (req, res) => {
  const title = str(req.body.title, 200);
  const sector = str(req.body.sector, 150);
  if (!title || !sector) return res.status(400).json({ error: 'missing_fields' });
  const clientName = str(req.body.clientName, 200);
  const description = str(req.body.description, 4000);
  const deadline = req.body.deadline && !Number.isNaN(Date.parse(req.body.deadline)) ? req.body.deadline : null;
  const allyIds = Array.isArray(req.body.allyIds) ? req.body.allyIds.map(idOf).filter(Boolean) : [];

  const { rows } = await db.query(
    `INSERT INTO joint_bids (title, sector, client_name, description, deadline) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [title, sector, clientName, description, deadline]
  );
  const bidId = rows[0].id;
  for (const allyId of allyIds) {
    await db.query(
      'INSERT INTO joint_bid_allies (joint_bid_id, alliance_agency_id) SELECT $1,$2 WHERE EXISTS (SELECT 1 FROM alliance_agencies WHERE id = $2)',
      [bidId, allyId]
    );
  }
  audit(req, 'joint_bid_created', { jointBidId: bidId, sector, allyIds });
  res.status(201).json({ ok: true, id: bidId });
}));

router.patch('/joint-bids/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  if (!(await db.query('SELECT id FROM joint_bids WHERE id = $1', [id])).rows[0]) return res.status(404).json({ error: 'not_found' });

  if (req.body.status !== undefined) {
    if (!JOINT_BID_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'invalid_status' });
    await db.query('UPDATE joint_bids SET status = $2 WHERE id = $1', [id, req.body.status]);
  }
  if (Array.isArray(req.body.allyIds)) {
    await db.query('DELETE FROM joint_bid_allies WHERE joint_bid_id = $1', [id]);
    for (const allyId of req.body.allyIds.map(idOf).filter(Boolean)) {
      await db.query(
        'INSERT INTO joint_bid_allies (joint_bid_id, alliance_agency_id) SELECT $1,$2 WHERE EXISTS (SELECT 1 FROM alliance_agencies WHERE id = $2)',
        [id, allyId]
      );
    }
  }
  audit(req, 'joint_bid_updated', { jointBidId: id, fields: Object.keys(req.body) });
  res.json({ ok: true });
}));

router.delete('/joint-bids/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query('DELETE FROM joint_bids WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'joint_bid_deleted', { jointBidId: id });
  res.json({ ok: true });
}));

// ---- Paramètres de paiement réels (cahier des charges, socle technique
// universel : "Intégration de paiements... Stripe, PayPal... et locales") —
// clés chiffrées via lib/secretsStore.js, jamais renvoyées en clair une fois
// enregistrées (seul un booléen "configuré" est exposé, même principe que les
// autres secrets de ce projet). Voir lib/payments/*.js pour l'utilisation réelle.
router.get('/payment-settings', ah(async (req, res) => {
  const [stripeKey, stripeWebhook, paypalId, paypalSecret, paypalMode, moncashId, moncashSecret, moncashMode,
    natcashPrivateKey, natcashPartnerCode, natcashFunctionCode, natcashUsername, natcashPassword, natcashCallbackUrl, natcashMode] = await Promise.all([
    secretsStore.get('stripe_secret_key'), secretsStore.get('stripe_webhook_secret'),
    secretsStore.get('paypal_client_id'), secretsStore.get('paypal_client_secret'), secretsStore.get('paypal_mode'),
    secretsStore.get('moncash_client_id'), secretsStore.get('moncash_client_secret'), secretsStore.get('moncash_mode'),
    secretsStore.get('natcash_private_key'), secretsStore.get('natcash_partner_code'), secretsStore.get('natcash_function_code'),
    secretsStore.get('natcash_username'), secretsStore.get('natcash_password'), secretsStore.get('natcash_callback_url'), secretsStore.get('natcash_mode'),
  ]);
  res.json({
    stripe: { configured: !!stripeKey, webhookConfigured: !!stripeWebhook },
    paypal: { configured: !!(paypalId && paypalSecret), mode: paypalMode === 'live' ? 'live' : 'sandbox' },
    moncash: { configured: !!(moncashId && moncashSecret), mode: moncashMode === 'live' ? 'live' : 'sandbox' },
    natcash: {
      configured: !!(natcashPrivateKey && natcashPartnerCode && natcashFunctionCode && natcashUsername && natcashPassword && natcashCallbackUrl),
      mode: natcashMode === 'live' ? 'live' : 'sandbox',
    },
  });
}));

router.post('/payment-settings/stripe', superAdminOnly, ah(async (req, res) => {
  const secretKey = str(req.body.secretKey, 300);
  const webhookSecret = str(req.body.webhookSecret, 300);
  if (!secretKey) return res.status(400).json({ error: 'missing_secret_key' });
  await secretsStore.set('stripe_secret_key', secretKey);
  if (webhookSecret) await secretsStore.set('stripe_webhook_secret', webhookSecret);
  audit(req, 'payment_settings_updated', { provider: 'stripe' });
  res.json({ ok: true });
}));

router.post('/payment-settings/paypal', superAdminOnly, ah(async (req, res) => {
  const clientId = str(req.body.clientId, 300);
  const clientSecret = str(req.body.clientSecret, 300);
  if (!clientId || !clientSecret) return res.status(400).json({ error: 'missing_fields' });
  await secretsStore.set('paypal_client_id', clientId);
  await secretsStore.set('paypal_client_secret', clientSecret);
  await secretsStore.set('paypal_mode', req.body.mode === 'live' ? 'live' : 'sandbox');
  audit(req, 'payment_settings_updated', { provider: 'paypal' });
  res.json({ ok: true });
}));

router.post('/payment-settings/moncash', superAdminOnly, ah(async (req, res) => {
  const clientId = str(req.body.clientId, 300);
  const clientSecret = str(req.body.clientSecret, 300);
  if (!clientId || !clientSecret) return res.status(400).json({ error: 'missing_fields' });
  await secretsStore.set('moncash_client_id', clientId);
  await secretsStore.set('moncash_client_secret', clientSecret);
  await secretsStore.set('moncash_mode', req.body.mode === 'live' ? 'live' : 'sandbox');
  audit(req, 'payment_settings_updated', { provider: 'moncash' });
  res.json({ ok: true });
}));

// Natcash : implémentation reconstruite depuis un SDK communautaire non-officiel
// (pas de documentation publique Natcom) — voir lib/payments/natcashProvider.js
// pour le détail et le niveau de confiance (plus faible que Stripe/PayPal/MonCash,
// à valider avec Natcom avant toute mise en production réelle).
router.post('/payment-settings/natcash', superAdminOnly, ah(async (req, res) => {
  const privateKey = str(req.body.privateKey, 300);
  const partnerCode = str(req.body.partnerCode, 300);
  const functionCode = str(req.body.functionCode, 300);
  const username = str(req.body.username, 300);
  const password = str(req.body.password, 300);
  const callbackUrl = str(req.body.callbackUrl, 500);
  if (!privateKey || !partnerCode || !functionCode || !username || !password || !callbackUrl) {
    return res.status(400).json({ error: 'missing_fields' });
  }
  await secretsStore.set('natcash_private_key', privateKey);
  await secretsStore.set('natcash_partner_code', partnerCode);
  await secretsStore.set('natcash_function_code', functionCode);
  await secretsStore.set('natcash_username', username);
  await secretsStore.set('natcash_password', password);
  await secretsStore.set('natcash_callback_url', callbackUrl);
  await secretsStore.set('natcash_mode', req.body.mode === 'live' ? 'live' : 'sandbox');
  audit(req, 'payment_settings_updated', { provider: 'natcash' });
  res.json({ ok: true });
}));

// ---- Comptes d'influenceurs IA (cahier des charges, Pilier 4 : "gestion à
// distance de comptes d'influenceurs IA sur les réseaux sociaux... pour toucher
// une audience mondiale") — voir lib/influencerScheduler.js,
// mastra/influencerContent.mjs, lib/metaPublishing.js. Seule 'facebook' publie
// réellement (Graph API, token chiffré via secretsStore/vault — même principe
// que meta_ads_token, voir plus bas) ; les autres plateformes restent des
// brouillons à publier manuellement (voir le commentaire détaillé dans
// migrations/029_ai_influencers.sql pour pourquoi).
const INFLUENCER_PLATFORMS = ['facebook', 'instagram', 'tiktok', 'linkedin', 'x', 'youtube'];

router.get('/ai-influencers', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT id, name, niche, voice, platform, status, facebook_page_id AS "facebookPageId", created_at AS "createdAt"
     FROM ai_influencers ORDER BY created_at DESC`
  )).rows;
  res.json(rows);
}));

router.post('/ai-influencers', superAdminOnly, ah(async (req, res) => {
  const name = str(req.body.name, 150);
  const niche = str(req.body.niche, 200);
  if (!name || !niche) return res.status(400).json({ error: 'missing_fields' });
  if (!INFLUENCER_PLATFORMS.includes(req.body.platform)) return res.status(400).json({ error: 'invalid_platform' });
  const voice = str(req.body.voice, 1000);

  const { rows } = await db.query(
    `INSERT INTO ai_influencers (name, niche, voice, platform) VALUES ($1,$2,$3,$4) RETURNING id`,
    [name, niche, voice, req.body.platform]
  );
  audit(req, 'ai_influencer_created', { influencerId: rows[0].id, platform: req.body.platform });
  res.status(201).json({ ok: true, id: rows[0].id });
}));

router.patch('/ai-influencers/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  if (!['active', 'paused'].includes(req.body.status)) return res.status(400).json({ error: 'invalid_status' });
  const { rowCount } = await db.query('UPDATE ai_influencers SET status = $2 WHERE id = $1', [id, req.body.status]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'ai_influencer_status_changed', { influencerId: id, status: req.body.status });
  res.json({ ok: true });
}));

router.delete('/ai-influencers/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  await secretsStore.remove(`influencer_meta_token:${id}`);
  const { rowCount } = await db.query('DELETE FROM ai_influencers WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'not_found' });
  audit(req, 'ai_influencer_deleted', { influencerId: id });
  res.json({ ok: true });
}));

// Branche la publication Facebook réelle pour cette persona : Page ID + token
// (jamais stocké en clair, voir lib/secretsStore.js/lib/vault.js). Nécessite
// côté Meta une Page dont l'admin a les droits + un token "pages_manage_posts"
// (App Review requis dès que ce n'est pas la propre Page de l'admin) — même
// parcours que client_ad_accounts, voir server/.env.example.
router.post('/ai-influencers/:id/meta-token', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const pageId = str(req.body.facebookPageId, 100);
  const accessToken = str(req.body.accessToken, 500);
  if (!pageId || !accessToken) return res.status(400).json({ error: 'missing_fields' });
  if (!(await db.query('SELECT id FROM ai_influencers WHERE id = $1', [id])).rows[0]) return res.status(404).json({ error: 'not_found' });

  await db.query('UPDATE ai_influencers SET facebook_page_id = $2 WHERE id = $1', [id, pageId]);
  await secretsStore.set(`influencer_meta_token:${id}`, accessToken);
  audit(req, 'ai_influencer_meta_token_set', { influencerId: id });
  res.json({ ok: true });
}));

router.get('/influencer-posts', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT p.id, p.influencer_id AS "influencerId", i.name AS "influencerName", p.platform,
            p.caption_draft AS "captionDraft", p.status, p.external_post_id AS "externalPostId",
            p.error, p.created_at AS "createdAt"
     FROM influencer_posts p JOIN ai_influencers i ON i.id = p.influencer_id
     ORDER BY p.created_at DESC LIMIT 100`
  )).rows;
  res.json(rows);
}));

// Seule route de cette section qui ENVOIE réellement quelque chose à un tiers
// (Facebook) — tout le reste ne fait que proposer un brouillon. Si la persona
// n'a pas de Page Facebook configurée (voir .../meta-token) ou si la plateforme
// n'est pas 'facebook', échoue proprement : le brouillon reste visible pour
// publication manuelle, rien ne casse.
router.post('/influencer-posts/:id/publish', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const post = (await db.query(
    `SELECT p.*, i.facebook_page_id FROM influencer_posts p JOIN ai_influencers i ON i.id = p.influencer_id
     WHERE p.id = $1 AND p.status = 'pending_review'`,
    [id]
  )).rows[0];
  if (!post) return res.status(404).json({ error: 'not_found_or_already_decided' });
  if (post.platform !== 'facebook') return res.status(400).json({ error: 'manual_publish_required', message: 'Seule Facebook publie automatiquement — copie le brouillon pour les autres plateformes.' });
  if (!post.facebook_page_id) return res.status(503).json({ error: 'meta_not_configured', message: "Aucune Page Facebook/token configuré pour cette persona." });

  const token = await secretsStore.get(`influencer_meta_token:${post.influencer_id}`);
  if (!token) return res.status(503).json({ error: 'meta_not_configured', message: "Token Facebook introuvable — reconfigure-le." });

  try {
    const externalPostId = await metaPublishing.postToFacebookPage(post.facebook_page_id, token, post.caption_draft);
    await db.query("UPDATE influencer_posts SET status = 'published', external_post_id = $2, published_at = now() WHERE id = $1", [id, externalPostId]);
    audit(req, 'influencer_post_published', { postId: id, externalPostId });
    res.json({ ok: true, externalPostId });
  } catch (err) {
    await db.query("UPDATE influencer_posts SET status = 'failed', error = $2 WHERE id = $1", [id, err.message]);
    res.status(502).json({ error: 'publish_failed', message: err.message });
  }
}));

// Confirmation manuelle après publication à la main (TikTok/Instagram/LinkedIn/X,
// ou Facebook si l'admin préfère publier lui-même).
router.post('/influencer-posts/:id/mark-published', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query(
    "UPDATE influencer_posts SET status = 'published', published_at = now() WHERE id = $1 AND status = 'pending_review'",
    [id]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found_or_already_decided' });
  audit(req, 'influencer_post_marked_published', { postId: id });
  res.json({ ok: true });
}));

router.post('/influencer-posts/:id/dismiss', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const { rowCount } = await db.query(
    "UPDATE influencer_posts SET status = 'dismissed' WHERE id = $1 AND status = 'pending_review'",
    [id]
  );
  if (!rowCount) return res.status(404).json({ error: 'not_found_or_already_decided' });
  audit(req, 'influencer_post_dismissed', { postId: id });
  res.json({ ok: true });
}));

// ---- Grand livre transparent : ventilation budget pub / honoraires agence ----
// Les deux montants doivent couvrir le total facturé (tolérance 1 centime pour les
// arrondis) — sinon la "transparence" affichée au client serait fausse par
// construction. Réservé super_admin : c'est une donnée financière, pas juste de
// l'affichage.
router.post('/invoices/:id/breakdown', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  // Contrairement à money() (utilisé ailleurs pour des montants toujours > 0), un
  // des deux volets PEUT légitimement être nul — ex: un projet 100% honoraires,
  // sans budget publicitaire géré pour ce client.
  const nonNegativeMoney = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1e7 ? Math.round(n * 100) / 100 : null; };
  const adBudgetUsd = nonNegativeMoney(req.body.adBudgetUsd);
  const agencyFeeUsd = nonNegativeMoney(req.body.agencyFeeUsd);
  if (adBudgetUsd === null || agencyFeeUsd === null) return res.status(400).json({ error: 'invalid_amounts' });

  const invoice = (await db.query('SELECT amount FROM invoices WHERE id = $1', [id])).rows[0];
  if (!invoice) return res.status(404).json({ error: 'not_found' });
  if (Math.abs(adBudgetUsd + agencyFeeUsd - Number(invoice.amount)) > 0.01) {
    return res.status(400).json({ error: 'breakdown_mismatch', message: `La somme doit égaler le montant facturé (${invoice.amount}).` });
  }

  await db.query('UPDATE invoices SET ad_budget_usd = $2, agency_fee_usd = $3 WHERE id = $1', [id, adBudgetUsd, agencyFeeUsd]);
  audit(req, 'invoice_breakdown_set', { invoiceId: id, adBudgetUsd, agencyFeeUsd });
  res.json({ ok: true });
}));

// ---- Export comptable 1-clic (voir lib/accountingExport.js) ----
// Réservé super_admin : un export en masse de toutes les données financières est
// plus sensible qu'une simple consultation ligne par ligne (risque d'exfiltration
// plus élevé), même si c'est techniquement un GET.
router.get('/accounting-export', superAdminOnly, ah(async (req, res) => {
  const format = req.query.format === 'json' ? 'json' : 'csv';
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : null;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : null;

  const invParams = [];
  let invWhere = '';
  if (from) { invParams.push(from); invWhere += ` AND i.due_date >= $${invParams.length}`; }
  if (to) { invParams.push(to); invWhere += ` AND i.due_date <= $${invParams.length}`; }
  const invoices = (await db.query(
    `SELECT i.code, i.amount, i.currency, i.status, to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
            i.ad_budget_usd, i.agency_fee_usd, c.name AS client_name
     FROM invoices i JOIN clients c ON c.id = i.client_id WHERE 1=1 ${invWhere} ORDER BY i.due_date`,
    invParams
  )).rows;

  const commParams = [];
  let commWhere = '';
  if (from) { commParams.push(from); commWhere += ` AND i.due_date >= $${commParams.length}`; }
  if (to) { commParams.push(to); commWhere += ` AND i.due_date <= $${commParams.length}`; }
  const commissionRows = (await db.query(
    `SELECT ce.description, ce.payout_status, i.code AS invoice_code, to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
            i.amount AS invoice_amount, i.currency, p.name AS partner_name, p.commission_rate
     FROM commission_events ce JOIN invoices i ON i.id = ce.invoice_id JOIN partners p ON p.id = ce.partner_id
     WHERE 1=1 ${commWhere} ORDER BY i.due_date`,
    commParams
  )).rows;
  const commissions = commissionRows.map(c => ({
    date: c.due_date, description: c.description, payoutStatus: c.payout_status,
    invoiceCode: c.invoice_code, currency: c.currency, partnerName: c.partner_name,
    commissionAmount: Math.round(Number(c.invoice_amount) * Number(c.commission_rate) / 100 * 100) / 100,
  }));

  const aiParams = [];
  let aiWhere = '';
  if (from) { aiParams.push(from); aiWhere += ` AND created_at >= $${aiParams.length}`; }
  if (to) { aiParams.push(to); aiWhere += ` AND created_at <= $${aiParams.length}`; }
  const aiCostRows = (await db.query(
    `SELECT to_char(date_trunc('month', created_at), 'YYYY-MM-DD') AS month, agent, model, count(*) AS calls, sum(cost_usd) AS cost_usd
     FROM ai_spend_log WHERE 1=1 ${aiWhere} GROUP BY date_trunc('month', created_at), agent, model ORDER BY month`,
    aiParams
  )).rows;
  const aiCosts = aiCostRows.map(a => ({ month: a.month, agent: a.agent, model: a.model, calls: a.calls, costUsd: a.cost_usd }));

  const entries = accountingExport.buildLedgerEntries({ invoices, commissions, aiCosts });
  audit(req, 'accounting_export_generated', { format, from, to, entryCount: entries.length });

  const filename = `export-comptable-${new Date().toISOString().slice(0, 10)}.${format}`;
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  if (format === 'json') {
    res.json(entries);
  } else {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.send(accountingExport.toCsv(entries));
  }
}));

router.post('/commissions', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const partnerId = idOf(b.partnerId), invoiceId = idOf(b.invoiceId);
  if (!partnerId || !invoiceId) return res.status(400).json({ error: 'missing_fields' });
  if (!(await db.query('SELECT id FROM partners WHERE id = $1', [partnerId])).rows[0]) return res.status(404).json({ error: 'partner_not_found' });
  if (!(await db.query('SELECT id FROM invoices WHERE id = $1', [invoiceId])).rows[0]) return res.status(404).json({ error: 'invoice_not_found' });
  // Avant : la même facture pouvait être liée deux fois au même partenaire → commission versée en double.
  if ((await db.query('SELECT id FROM commission_events WHERE partner_id = $1 AND invoice_id = $2', [partnerId, invoiceId])).rows[0]) {
    return res.status(409).json({ error: 'already_exists', message: 'Cette commission existe déjà pour ce partenaire et cette facture.' });
  }

  const { rows } = await db.query(
    "INSERT INTO commission_events (partner_id, invoice_id, description, payout_status) VALUES ($1,$2,$3,'not_paid') RETURNING id",
    [partnerId, invoiceId, str(b.description, 300)]
  );
  const id = rows[0].id;
  audit(req, 'commission_created', { id, partnerId, invoiceId });
  res.status(201).json({ ok: true, id });
}));

// All commission events across every partner, fully resolved — for the admin's own view.
router.get('/commissions', ah(async (req, res) => {
  const events = (await db.query('SELECT * FROM commission_events ORDER BY id DESC')).rows;
  const rows = (await Promise.all(events.map(async ev => {
    const partner = (await db.query('SELECT * FROM partners WHERE id = $1', [ev.partner_id])).rows[0];
    const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1', [ev.invoice_id])).rows[0];
    if (!partner || !invoice) return null;
    const commission = Math.round((Number(invoice.amount) * Number(partner.commission_rate)) / 100 * 100) / 100;
    let status;
    if (invoice.status !== 'paid') status = 'pending';
    else if (ev.payout_status === 'paid_out') status = 'paid_out';
    else status = 'due';
    return { id: ev.id, partner: partner.name, invoiceCode: invoice.code, amount: Number(invoice.amount), currency: invoice.currency, commission, status, description: ev.description };
  }))).filter(Boolean);
  res.json(rows);
}));

// Mark a commission as actually paid out (after a real Wise/Payoneer/bank transfer).
router.post('/commissions/:id/mark-paid', superAdminOnly, ah(async (req, res) => {
  const ev = (await db.query('SELECT * FROM commission_events WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!ev) return res.status(404).json({ error: 'not_found' });
  if (ev.payout_status === 'paid_out') return res.status(409).json({ error: 'already_paid_out' });
  // Avant : on pouvait marquer « versée » une commission dont le client n'avait pas encore payé la facture.
  const invoice = (await db.query('SELECT * FROM invoices WHERE id = $1', [ev.invoice_id])).rows[0];
  if (!invoice || invoice.status !== 'paid') return res.status(409).json({ error: 'invoice_not_paid', message: 'La facture du client n’est pas encore payée.' });
  await db.query("UPDATE commission_events SET payout_status = 'paid_out', paid_out_at = now() WHERE id = $1", [ev.id]);
  audit(req, 'commission_paid_out', { id: ev.id, partnerId: ev.partner_id, invoiceId: ev.invoice_id });
  res.json({ ok: true });
}));

// ---- Live counter-band stats ----
router.get('/stats', ah(async (req, res) => {
  const row = (await db.query('SELECT * FROM stats WHERE id = 1')).rows[0];
  res.json(row
    ? { hoursDestroyed: Number(row.hours_destroyed), revenueGenerated: Number(row.revenue_generated), errorsAvoided: Number(row.errors_avoided) }
    : { hoursDestroyed: 0, revenueGenerated: 0, errorsAvoided: 0 });
}));

router.post('/stats', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const n = v => { const x = Number(v); return Number.isFinite(x) && x >= 0 && x <= 1e9 ? x : 0; }; // ce compteur est PUBLIC sur le site
  await db.query(
    `INSERT INTO stats (id, hours_destroyed, revenue_generated, errors_avoided, month) VALUES (1,$1,$2,$3,$4)
     ON CONFLICT (id) DO UPDATE SET hours_destroyed = EXCLUDED.hours_destroyed,
       revenue_generated = EXCLUDED.revenue_generated, errors_avoided = EXCLUDED.errors_avoided, month = EXCLUDED.month`,
    [n(b.hoursDestroyed), n(b.revenueGenerated), n(b.errorsAvoided), new Date().toISOString().slice(0, 7)]
  );
  audit(req, 'stats_updated');
  res.json({ ok: true });
}));

// ---- Video submission queue (SOP M3 / Assistant Monteur Vidéo IA) ----
router.get('/videos', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM videos ORDER BY created_at DESC')).rows);
}));

const ALLOWED_VIDEO_STATUSES = ['submitted', 'in_review', 'approved', 'published', 'rejected'];
router.post('/videos/:id/status', superAdminOnly, ah(async (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_VIDEO_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const v = (await db.query('SELECT id FROM videos WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!v) return res.status(404).json({ error: 'not_found' });
  await db.query('UPDATE videos SET status = $2 WHERE id = $1', [v.id, status]);
  audit(req, 'video_status', { id: v.id, status });
  res.json({ ok: true });
}));

// Un fichier envoyé par un partenaire est une donnée NON FIABLE : on ne l'affiche jamais comme une page.
const VIDEO_MIME = { mp4: 'video/mp4', mov: 'video/quicktime', avi: 'video/x-msvideo', webm: 'video/webm' };
router.get('/videos/:id/file', ah(async (req, res) => {
  const v = (await db.query('SELECT * FROM videos WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!v) return res.status(404).send('Vidéo introuvable.');
  const filePath = videoPath(v.filename); // refuse tout chemin hors du dossier d'envoi
  if (!filePath) return res.status(404).send('Fichier introuvable sur le disque.');
  const ext = path.extname(filePath).slice(1).toLowerCase();
  res.set({
    'Content-Type': VIDEO_MIME[ext] || 'application/octet-stream', // jamais déduit d'un nom choisi par l'utilisateur
    'Content-Disposition': `attachment; filename="video-${v.id}.${VIDEO_MIME[ext] ? ext : 'bin'}"`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'", // même ouvert directement, le fichier ne peut rien exécuter
  });
  res.sendFile(filePath, { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) res.status(404).send('Fichier introuvable sur le disque.');
  });
}));

// ---- Agent Neuro-Closer : conversations de qualification ----
router.get('/neuro-closer', ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM neuro_closer_sessions ORDER BY updated_at DESC LIMIT 200');
  res.json(rows);
}));

router.get('/neuro-closer/:id', ah(async (req, res) => {
  const sid = idOf(req.params.id);
  if (!sid) return res.status(400).json({ error: 'invalid_id' });
  const session = (await db.query('SELECT * FROM neuro_closer_sessions WHERE id = $1', [sid])).rows[0];
  if (!session) return res.status(404).json({ error: 'not_found' });
  const messages = (await db.query('SELECT role, content, created_at FROM neuro_closer_messages WHERE session_id = $1 ORDER BY id', [sid])).rows;
  res.json({ session, messages });
}));

// ---- Creator/Influencer applications (Hub) ----
router.get('/creator-applications', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM creator_applications ORDER BY created_at DESC')).rows);
}));

// ---- Gatekeeper IA : entretiens de candidature (Créateurs Élite) ----
router.get('/creator-gatekeeper', ah(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM creator_gatekeeper_sessions ORDER BY updated_at DESC LIMIT 200');
  res.json(rows);
}));

router.get('/creator-gatekeeper/:id', ah(async (req, res) => {
  const sid = idOf(req.params.id);
  if (!sid) return res.status(400).json({ error: 'invalid_id' });
  const session = (await db.query('SELECT * FROM creator_gatekeeper_sessions WHERE id = $1', [sid])).rows[0];
  if (!session) return res.status(404).json({ error: 'not_found' });
  const messages = (await db.query('SELECT role, content, created_at FROM creator_gatekeeper_messages WHERE session_id = $1 ORDER BY id', [sid])).rows;
  const application = session.application_id
    ? (await db.query('SELECT * FROM creator_applications WHERE id = $1', [session.application_id])).rows[0]
    : null;
  res.json({ session, messages, application });
}));

router.post('/creator-applications/:id/approve', superAdminOnly, ah(async (req, res) => {
  const app = (await db.query('SELECT * FROM creator_applications WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!app) return res.status(404).json({ error: 'not_found' });
  if (app.status !== 'en_attente') return res.status(409).json({ error: 'already_processed' });

  const b = req.body || {};
  const email = mail(app.email);
  if (!email) return res.status(400).json({ error: 'invalid_application_email' });
  const weak = pwProblem(b.password, email);
  if (!b.password || weak) return res.status(400).json({ error: 'weak_password', message: weak || undefined });
  const commissionRate = rate(b.commissionRate, 70); // 70% par défaut, conforme à la règle Influence
  const depositAmount = b.depositAmount == null || b.depositAmount === '' ? 500 : money(b.depositAmount, 100000);
  if (commissionRate === null) return res.status(400).json({ error: 'invalid_rate', message: 'Le taux de commission doit être entre 0 et 100.' });
  if (depositAmount === null) return res.status(400).json({ error: 'invalid_amount' });

  let result;
  try {
    result = await approveCreatorApplication(app, { passwordPlain: b.password, commissionRate, depositAmount });
  } catch (e) {
    if (e.code === 'email_taken') return res.status(409).json({ error: 'email_taken' });
    throw e;
  }
  result.id = result.partnerId; // compat avec le reste de cette route (audit, reponse)

  audit(req, 'creator_approved', { applicationId: app.id, partnerId: result.id, commissionRate, depositAmount });
  res.status(201).json({ ok: true, partnerId: result.id, referralBonus: result.referralBonus });
}));

// Mise à jour manuelle du statut de la caution (encaissée / remboursée) — même logique
// honnête que les commissions : ça reflète un vrai virement fait hors-ligne, ça n'en déclenche pas un.
const DEPOSIT_FLOW = { en_attente: ['recue'], recue: ['remboursee'], remboursee: [] }; // un remboursement suppose une caution reçue
router.post('/creators/:id/deposit-status', superAdminOnly, ah(async (req, res) => {
  const { status } = req.body || {};
  if (!['en_attente', 'recue', 'remboursee'].includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const partner = (await db.query("SELECT * FROM partners WHERE id = $1 AND type = 'creator'", [idOf(req.params.id)])).rows[0];
  if (!partner) return res.status(404).json({ error: 'not_found' });
  if (!(DEPOSIT_FLOW[partner.deposit_status || 'en_attente'] || []).includes(status)) {
    return res.status(409).json({ error: 'invalid_transition', message: `Passage impossible de « ${partner.deposit_status} » à « ${status} ».` });
  }
  await db.query('UPDATE partners SET deposit_status = $2 WHERE id = $1', [partner.id, status]);
  audit(req, 'deposit_status', { partnerId: partner.id, from: partner.deposit_status, to: status });
  res.json({ ok: true });
}));

router.post('/creator-applications/:id/reject', superAdminOnly, ah(async (req, res) => {
  const app = (await db.query('SELECT * FROM creator_applications WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!app) return res.status(404).json({ error: 'not_found' });
  // Avant : on pouvait « refuser » une candidature déjà approuvée, en laissant le compte partenaire actif.
  if (app.status !== 'en_attente') return res.status(409).json({ error: 'already_processed' });
  await db.query("UPDATE creator_applications SET status = 'refuse' WHERE id = $1", [app.id]);
  audit(req, 'creator_rejected', { applicationId: app.id });
  res.json({ ok: true });
}));

// ---- Missions (UGC / Influence) ----

async function recomputeTier(client, partnerId) {
  const partner = (await client.query('SELECT * FROM partners WHERE id = $1', [partnerId])).rows[0];
  if (!partner || partner.type !== 'creator') return;
  const tier = (partner.points || 0) >= TIER_THRESHOLD ? 'Créateur Élite' : 'Créateur Validé';
  await client.query('UPDATE partners SET tier = $2 WHERE id = $1', [partnerId, tier]);
}

router.get('/missions', ah(async (req, res) => {
  const missions = (await db.query('SELECT * FROM missions ORDER BY created_at DESC')).rows;
  const rows = await Promise.all(missions.map(async m => {
    const creator = (await db.query('SELECT name FROM partners WHERE id = $1', [m.creator_id])).rows[0];
    return { ...m, creatorName: creator ? creator.name : '—' };
  }));
  res.json(rows);
}));

router.post('/missions', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const creatorId = idOf(b.creatorId), client = str(b.client, 200), agreedAmount = money(b.agreedAmount);
  if (!creatorId || !client || !b.type || b.agreedAmount == null || b.agreedAmount === '') return res.status(400).json({ error: 'missing_fields' });
  if (!['UGC', 'Influence'].includes(b.type)) return res.status(400).json({ error: 'invalid_type' });
  if (agreedAmount === null) return res.status(400).json({ error: 'invalid_amount', message: 'Montant invalide (nombre positif).' }); // avant : NaN, négatif ou infini acceptés
  if (!(await db.query('SELECT id FROM partners WHERE id = $1', [creatorId])).rows[0]) return res.status(404).json({ error: 'creator_not_found' });

  const { rows } = await db.query(
    `INSERT INTO missions (creator_id, client, type, description, agreed_amount, status, deliverable_url)
     VALUES ($1,$2,$3,$4,$5,'assignee','') RETURNING id`,
    [creatorId, client, b.type, str(b.description, 500), agreedAmount]
  );
  const id = rows[0].id;
  audit(req, 'mission_created', { id, creatorId, agreedAmount });
  res.status(201).json({ ok: true, id });
}));

const ALLOWED_MISSION_STATUSES = ['assignee', 'livre', 'valide', 'paye'];
// Le circuit va dans un seul sens (on peut renvoyer une livraison au créateur). Pas de saut direct vers « payée ».
const MISSION_FLOW = { assignee: ['livre'], livre: ['valide', 'assignee'], valide: ['paye'], paye: [] };
router.post('/missions/:id/status', superAdminOnly, ah(async (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_MISSION_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid_status' });
  const mission = (await db.query('SELECT * FROM missions WHERE id = $1', [idOf(req.params.id)])).rows[0];
  if (!mission) return res.status(404).json({ error: 'not_found' });
  if (!(MISSION_FLOW[mission.status] || []).includes(status)) {
    return res.status(409).json({ error: 'invalid_transition', message: `Passage impossible de « ${mission.status} » à « ${status} ».` });
  }

  const alreadyAwarded = mission.points_awarded === true || ['valide', 'paye'].includes(mission.status);

  await db.run(async client => {
    await client.query('UPDATE missions SET status = $2 WHERE id = $1', [mission.id, status]);
    // +10 points UNE seule fois par mission (avant : valide → livre → valide redonnait 10 points à chaque aller-retour).
    if (status === 'valide' && !alreadyAwarded) {
      const creator = (await client.query('SELECT * FROM partners WHERE id = $1', [mission.creator_id])).rows[0];
      if (creator) {
        await client.query('UPDATE partners SET points = $2 WHERE id = $1', [creator.id, (creator.points || 0) + 10]);
        await client.query('UPDATE missions SET points_awarded = true WHERE id = $1', [mission.id]);
        await recomputeTier(client, creator.id);
      }
    }
  });

  audit(req, 'mission_status', { id: mission.id, from: mission.status, to: status });
  res.json({ ok: true });
}));

// ---- Comptes admin (RBAC) — réservé au super_admin : c'est ici qu'on peut créer
// un compte 'support' (lecture seule) pour quelqu'un d'autre que toi, sans jamais
// lui donner les droits d'écriture (clients, partenaires, commissions...).
router.get('/admins', superAdminOnly, ah(async (req, res) => {
  const rows = (await db.query('SELECT id, name, email, role FROM admins ORDER BY id')).rows;
  res.json(rows);
}));

router.post('/admins', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 80), email = mail(b.email), role = str(b.role, 20);
  if (!name || !email || !b.password || !['super_admin', 'support'].includes(role)) {
    return res.status(400).json({ error: 'missing_fields' });
  }
  const weak = pwProblem(b.password, email);
  if (weak) return res.status(400).json({ error: 'weak_password', message: weak });
  if ((await db.query('SELECT id FROM admins WHERE email = $1', [email])).rows[0]) return res.status(409).json({ error: 'email_taken' });

  const { rows } = await db.query(
    `INSERT INTO admins (email, password_hash, password_algo, name, role, token_version) VALUES ($1,$2,'argon2',$3,$4,0) RETURNING id`,
    [email, await password.hash(b.password), name, role]
  );
  audit(req, 'admin_created', { adminId: rows[0].id, role });
  res.status(201).json({ ok: true, id: rows[0].id });
}));

// ---- Coupe-circuit budgétaire (voir lib/budgetGuard.js) ----
// Seule la portée 'agency'/'default' est réellement exercée aujourd'hui (voir le
// commentaire dans lib/budgetGuard.js) — scopeType/scopeId acceptés en paramètres
// pour que l'API soit prête le jour où un agent IA par client existera, sans
// redesign. Pas de limite configurée (monthlyLimitUsd = null) = pas de coupure,
// comportement inchangé par rapport à avant cette fonctionnalité.
router.get('/ai-budget', ah(async (req, res) => {
  const scopeType = ['agency', 'client'].includes(req.query.scopeType) ? req.query.scopeType : 'agency';
  const scopeId = str(req.query.scopeId, 100) || 'default';
  const [monthlyLimitUsd, spentThisMonth, breakdown] = await Promise.all([
    budgetGuard.getBudget(db, scopeType, scopeId),
    budgetGuard.getMonthlySpend(db, scopeType, scopeId),
    db.query(
      `SELECT agent, model, count(*) AS calls, sum(input_tokens) AS "inputTokens", sum(output_tokens) AS "outputTokens", sum(cost_usd) AS "costUsd"
       FROM ai_spend_log WHERE scope_type = $1 AND scope_id = $2 AND created_at >= date_trunc('month', now())
       GROUP BY agent, model ORDER BY sum(cost_usd) DESC`,
      [scopeType, scopeId]
    ).then(r => r.rows),
  ]);
  res.json({ scopeType, scopeId, monthlyLimitUsd, spentThisMonth, breakdown });
}));

router.post('/ai-budget', superAdminOnly, ah(async (req, res) => {
  const scopeType = ['agency', 'client'].includes(req.body.scopeType) ? req.body.scopeType : 'agency';
  const scopeId = str(req.body.scopeId, 100) || 'default';
  const limit = Number(req.body.monthlyLimitUsd);
  if (!Number.isFinite(limit) || limit <= 0) return res.status(400).json({ error: 'invalid_limit' });
  await db.query(
    `INSERT INTO ai_budgets (scope_type, scope_id, monthly_limit_usd) VALUES ($1,$2,$3)
     ON CONFLICT (scope_type, scope_id) DO UPDATE SET monthly_limit_usd = EXCLUDED.monthly_limit_usd, updated_at = now()`,
    [scopeType, scopeId, limit]
  );
  audit(req, 'ai_budget_updated', { scopeType, scopeId, limit });
  res.json({ ok: true });
}));

// ---- Dashboard temps réel des conversations IA actives ----
// "Temps réel" = rafraîchissement automatique côté client (voir admin.js,
// renderLiveConversations) toutes les quelques secondes, PAS un WebSocket/SSE avec
// push serveur : en cluster multi-worker (voir cluster.js), un vrai push demanderait
// soit des sessions collantes (sticky sessions), soit un relais Redis pub/sub entre
// workers — complexité réelle pour un gain quasi nul sur un tableau de bord interne
// consulté par un humain (une fraîcheur de quelques secondes suffit largement).
// "Actif" = dernière activité (updated_at) dans la fenêtre demandée — PAS une vraie
// présence en ligne (pas de heartbeat/connexion persistante dans cette architecture) :
// un visiteur qui a fermé l'onglet sans revenir reste "actif" jusqu'à expiration de
// la fenêtre, comme n'importe quel indicateur basé sur l'activité plutôt que la connexion.
router.get('/active-conversations', ah(async (req, res) => {
  const minutes = Math.min(60, Math.max(1, Number(req.query.minutes) || 5));
  const [nc, gk] = await Promise.all([
    db.query(
      `SELECT s.id, s.status, s.message_count AS "messageCount", s.sector, s.pole,
              s.contact_name AS "contactName", s.updated_at AS "updatedAt",
              (SELECT content FROM neuro_closer_messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS "lastMessage"
       FROM neuro_closer_sessions s
       WHERE s.updated_at > now() - ($1 * interval '1 minute')
       ORDER BY s.updated_at DESC`,
      [minutes]
    ),
    db.query(
      `SELECT s.id, s.status, s.message_count AS "messageCount", s.updated_at AS "updatedAt",
              (SELECT content FROM creator_gatekeeper_messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS "lastMessage"
       FROM creator_gatekeeper_sessions s
       WHERE s.updated_at > now() - ($1 * interval '1 minute') AND s.status != 'completed'
       ORDER BY s.updated_at DESC`,
      [minutes]
    ),
  ]);
  const conversations = [
    ...nc.rows.map(r => ({ agent: 'neuro_closer', ...r, lastMessage: (r.lastMessage || '').slice(0, 160) })),
    ...gk.rows.map(r => ({ agent: 'gatekeeper', ...r, lastMessage: (r.lastMessage || '').slice(0, 160) })),
  ].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json({ minutes, conversations });
}));

// ---- Audit trail des décisions IA (voir migrations/014_ai_decisions.sql) — le
// "pourquoi" de chaque décision significative des agents (lead capturé, candidature
// approuvée/refusée/escaladée), fourni par le modèle lui-même. Ouvert aux deux rôles
// admin (contrairement au journal de sécurité ci-dessous) : comprendre pourquoi un
// lead ou une candidature a été traité ainsi est une donnée opérationnelle, pas un
// événement de sécurité.
router.get('/ai-decisions', ah(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const agent = ['neuro_closer', 'gatekeeper'].includes(req.query.agent) ? req.query.agent : null;
  const rows = (await db.query(
    `SELECT id, agent, session_id AS "sessionId", decision, reasoning, details, model, created_at AS "createdAt"
     FROM ai_decisions ${agent ? 'WHERE agent = $2' : ''} ORDER BY id DESC LIMIT $1`,
    agent ? [limit, agent] : [limit]
  )).rows;
  res.json(rows);
}));

// ---- Journal d'audit immuable (voir lib/auditChain.js) — réservé au super_admin :
// ce sont les traces de sécurité (connexions, échecs, actions admin), pas une donnée
// opérationnelle que l'admin 'support' a besoin de consulter au quotidien.
router.get('/audit-logs', superAdminOnly, ah(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const rows = (await db.query(
    'SELECT id, ts, event, ip, actor_type, actor_id, extra FROM audit_logs ORDER BY id DESC LIMIT $1', [limit]
  )).rows;
  res.json(rows);
}));

router.get('/audit-logs/verify', superAdminOnly, ah(async (req, res) => {
  const result = await auditChain.verifyChain();
  res.json(result);
}));

// ---- Créneaux de rendez-vous proposés aux prospects qualifiés par le Neuro-Closer ----
router.get('/appointment-slots', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT s.id, s.starts_at, s.duration_minutes, s.status, s.booked_at,
            l.name AS lead_name, l.email AS lead_email
     FROM appointment_slots s LEFT JOIN leads l ON l.id = s.lead_id
     ORDER BY s.starts_at ASC`
  )).rows;
  res.json(rows);
}));

router.post('/appointment-slots', superAdminOnly, ah(async (req, res) => {
  const b = req.body || {};
  const startsAt = new Date(b.startsAt);
  const duration = Number(b.durationMinutes) || 15;
  if (isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now()) {
    return res.status(400).json({ error: 'invalid_date', message: 'Date invalide ou dans le passé.' });
  }
  if (duration < 5 || duration > 240) return res.status(400).json({ error: 'invalid_duration' });
  const { rows } = await db.query(
    'INSERT INTO appointment_slots (starts_at, duration_minutes) VALUES ($1,$2) RETURNING id',
    [startsAt, duration]
  );
  audit(req, 'appointment_slot_created', { slotId: rows[0].id, startsAt: startsAt.toISOString() });
  res.status(201).json({ ok: true, id: rows[0].id });
}));

router.post('/appointment-slots/:id/cancel', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  await db.query("UPDATE appointment_slots SET status = 'cancelled' WHERE id = $1 AND status != 'cancelled'", [id]);
  audit(req, 'appointment_slot_cancelled', { slotId: id });
  res.json({ ok: true });
}));

// ---- Base de connaissances RAG (voir lib/ragIngest.js, lib/embeddings.js) —
// documents que le Neuro-Closer consulte pour répondre sans improviser. Upload
// réservé au super_admin (les PDF peuvent contenir des tarifs/infos internes).
const RAG_UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'rag');
fs.mkdirSync(RAG_UPLOAD_DIR, { recursive: true, mode: 0o750 });
const ragUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, RAG_UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.pdf'),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype === 'application/pdf'),
});

// Le type annoncé par le navigateur est falsifiable : on vérifie l'en-tête réel du fichier.
function isPdfFile(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(5);
  const n = fs.readSync(fd, buf, 0, 5, 0);
  fs.closeSync(fd);
  return n >= 5 && buf.toString('latin1', 0, 4) === '%PDF';
}

router.get('/rag-documents', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT d.id, d.title, d.filename, d.created_at, count(c.id) AS chunk_count
     FROM rag_documents d LEFT JOIN rag_chunks c ON c.document_id = d.id
     GROUP BY d.id ORDER BY d.created_at DESC`
  )).rows;
  res.json({ configured: embeddings.isConfigured(), documents: rows });
}));

router.post('/rag-documents', superAdminOnly, ragUpload.single('file'), ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'missing_file' });
  const cleanup = () => fs.unlink(req.file.path, () => {});

  if (!isPdfFile(req.file.path)) { cleanup(); return res.status(400).json({ error: 'invalid_file_type', message: 'Le fichier ne ressemble pas à un vrai PDF.' }); }
  if (!embeddings.isConfigured()) { cleanup(); return res.status(503).json({ error: 'rag_not_configured', message: "VOYAGE_API_KEY n'est pas configurée — voir server/.env.example." }); }

  try {
    const { PDFParse } = require('pdf-parse');
    const parser = new PDFParse({ data: fs.readFileSync(req.file.path) });
    const extracted = await parser.getText();
    await parser.destroy();
    const text = extracted.text.replace(/-- \d+ of \d+ --/g, ' ');

    const title = str((req.body || {}).title, 150) || req.file.originalname;
    const result = await ragIngest.ingestDocument({ title, filename: req.file.filename, uploadedBy: req.admin.aid, text });
    audit(req, 'rag_document_uploaded', { documentId: result.documentId, chunkCount: result.chunkCount });
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    cleanup();
    if (err.code === 'empty_document') return res.status(400).json({ error: 'empty_document', message: "Aucun texte extrait de ce PDF (scanné sans OCR ?)." });
    throw err;
  }
}));

router.delete('/rag-documents/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const doc = (await db.query('SELECT filename FROM rag_documents WHERE id = $1', [id])).rows[0];
  if (!doc) return res.status(404).json({ error: 'not_found' });
  await db.query('DELETE FROM rag_documents WHERE id = $1', [id]); // ON DELETE CASCADE vide rag_chunks
  fs.unlink(path.join(RAG_UPLOAD_DIR, doc.filename), () => {});
  audit(req, 'rag_document_deleted', { documentId: id });
  res.json({ ok: true });
}));

// ---- Bibliothèque d'études de cas (cahier des charges, section 5 : "documenter
// chaque campagne réussie... pour en faire une étude de cas SERVANT À DÉMARCHER
// d'autres industries") — une fois publiée, le texte est injecté dans la MÊME
// base de connaissances que le Neuro-Closer public consulte déjà (rag_documents/
// rag_chunks, voir lib/ragIngest.js) : ça ne reste pas un classeur mort, l'agent
// peut vraiment la citer en conversation avec un prospect.
function caseStudyText(cs) {
  return `Étude de cas — ${cs.title}\nSecteur : ${cs.sector}\n\nDéfi initial :\n${cs.challenge}\n\nSolution mise en place :\n${cs.solution}\n\nRésultats :\n${cs.results}`;
}

async function unpublishCaseStudy(cs) {
  if (cs.rag_document_id) {
    await db.query('DELETE FROM rag_documents WHERE id = $1', [cs.rag_document_id]); // cascade vide rag_chunks
  }
  await db.query('UPDATE case_studies SET published = false, rag_document_id = NULL WHERE id = $1', [cs.id]);
}

// Lève une erreur avec .code si le RAG n'est pas configuré (même convention que
// POST /rag-documents) — laissé à l'appelant de traduire en réponse HTTP.
async function publishCaseStudy(cs, adminId) {
  if (!embeddings.isConfigured()) {
    const err = new Error('rag_not_configured');
    err.code = 'rag_not_configured';
    throw err;
  }
  // Republier = retirer l'ancienne version du RAG d'abord, pour ne jamais laisser
  // deux versions (une à jour, une obsolète) répondre en même temps à l'agent.
  if (cs.rag_document_id) {
    await db.query('DELETE FROM rag_documents WHERE id = $1', [cs.rag_document_id]);
  }
  const result = await ragIngest.ingestDocument({
    title: `Étude de cas : ${cs.title}`,
    filename: `case-study-${cs.id}.txt`,
    uploadedBy: adminId,
    text: caseStudyText(cs),
  });
  await db.query('UPDATE case_studies SET published = true, rag_document_id = $2 WHERE id = $1', [cs.id, result.documentId]);
  return result;
}

router.get('/case-studies', ah(async (req, res) => {
  const rows = (await db.query(
    `SELECT cs.id, cs.client_id AS "clientId", c.name AS "clientName", cs.sector, cs.title, cs.challenge,
            cs.solution, cs.results, cs.published, cs.rag_document_id AS "ragDocumentId", cs.created_at AS "createdAt"
     FROM case_studies cs LEFT JOIN clients c ON c.id = cs.client_id
     ORDER BY cs.created_at DESC`
  )).rows;
  res.json(rows);
}));

router.post('/case-studies', superAdminOnly, ah(async (req, res) => {
  const sector = str(req.body.sector, 150);
  const title = str(req.body.title, 200);
  const challenge = str(req.body.challenge, 4000);
  const solution = str(req.body.solution, 4000);
  const results = str(req.body.results, 4000);
  if (!sector || !title || !challenge || !solution || !results) return res.status(400).json({ error: 'missing_fields' });
  const clientId = idOf(req.body.clientId); // null si absent/invalide — champ optionnel

  const { rows } = await db.query(
    `INSERT INTO case_studies (client_id, sector, title, challenge, solution, results)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [clientId, sector, title, challenge, solution, results]
  );
  audit(req, 'case_study_created', { caseStudyId: rows[0].id, sector });
  res.status(201).json({ ok: true, id: rows[0].id });
}));

router.patch('/case-studies/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const existing = (await db.query('SELECT * FROM case_studies WHERE id = $1', [id])).rows[0];
  if (!existing) return res.status(404).json({ error: 'not_found' });

  const fields = { sector: 'sector', title: 'title', challenge: 'challenge', solution: 'solution', results: 'results' };
  const updates = [];
  const values = [];
  for (const [bodyKey, col] of Object.entries(fields)) {
    if (req.body[bodyKey] !== undefined) {
      const v = str(req.body[bodyKey], col === 'sector' || col === 'title' ? 200 : 4000);
      if (!v) return res.status(400).json({ error: `invalid_${bodyKey}` });
      updates.push(`${col} = $${updates.length + 1}`); values.push(v);
    }
  }
  if (!updates.length) return res.status(400).json({ error: 'nothing_to_update' });
  values.push(id);
  await db.query(`UPDATE case_studies SET ${updates.join(', ')} WHERE id = $${values.length}`, values);

  // Si déjà publiée, republie automatiquement pour que le contenu cherché par
  // l'agent ne reste jamais en décalage avec ce que l'admin vient de modifier.
  if (existing.published) {
    const fresh = (await db.query('SELECT * FROM case_studies WHERE id = $1', [id])).rows[0];
    try {
      await publishCaseStudy(fresh, req.admin.aid);
    } catch (err) {
      if (err.code === 'rag_not_configured') { /* contenu mis à jour quand même, republication silencieusement sautée */ }
      else throw err;
    }
  }
  audit(req, 'case_study_updated', { caseStudyId: id, fields: Object.keys(req.body) });
  res.json({ ok: true });
}));

router.post('/case-studies/:id/publish', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const cs = (await db.query('SELECT * FROM case_studies WHERE id = $1', [id])).rows[0];
  if (!cs) return res.status(404).json({ error: 'not_found' });

  const wantPublished = req.body.published === true;
  try {
    if (wantPublished) await publishCaseStudy(cs, req.admin.aid);
    else await unpublishCaseStudy(cs);
  } catch (err) {
    if (err.code === 'rag_not_configured') return res.status(503).json({ error: 'rag_not_configured', message: "VOYAGE_API_KEY n'est pas configurée — voir server/.env.example." });
    if (err.code === 'empty_document') return res.status(400).json({ error: 'empty_document' });
    throw err;
  }
  audit(req, wantPublished ? 'case_study_published' : 'case_study_unpublished', { caseStudyId: id });
  res.json({ ok: true, published: wantPublished });
}));

router.delete('/case-studies/:id', superAdminOnly, ah(async (req, res) => {
  const id = idOf(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid_id' });
  const cs = (await db.query('SELECT * FROM case_studies WHERE id = $1', [id])).rows[0];
  if (!cs) return res.status(404).json({ error: 'not_found' });
  if (cs.rag_document_id) await db.query('DELETE FROM rag_documents WHERE id = $1', [cs.rag_document_id]);
  await db.query('DELETE FROM case_studies WHERE id = $1', [id]);
  audit(req, 'case_study_deleted', { caseStudyId: id });
  res.json({ ok: true });
}));

// ---- Journal des requêtes RAG manquées (voir la logique de seuil dans
// routes/neuroCloser.js, fonction buildRagContext) — ferme la boucle du RAG : dit
// précisément quelles questions de visiteurs n'ont trouvé aucun document pertinent,
// donc quoi uploader en priorité.
router.get('/rag-missed-queries', ah(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const rows = (await db.query(
    `SELECT id, query, reason, best_score AS "bestScore", created_at AS "createdAt"
     FROM rag_missed_queries ORDER BY id DESC LIMIT $1`,
    [limit]
  )).rows;
  res.json(rows);
}));

router.delete('/rag-missed-queries', superAdminOnly, ah(async (req, res) => {
  await db.query('DELETE FROM rag_missed_queries');
  audit(req, 'rag_missed_queries_cleared', {});
  res.json({ ok: true });
}));

module.exports = router;
