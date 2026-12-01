const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const cache = require('../lib/cache');

const router = express.Router();
const CACHE_KEY = 'stats:counters';
const CACHE_TTL = 30; // secondes — assez court pour qu'une mise à jour manuelle apparaisse vite

// ============================================================
// AIRTABLE HOOK — placeholder for your real credentials.
//
// Once you have an Airtable account + base, set these as
// environment variables (never hardcode them in this file):
//
//   AIRTABLE_API_KEY=pat_xxxxxxxxxxxx      (Airtable Personal Access Token)
//   AIRTABLE_BASE_ID=appXXXXXXXXXXXXXX     (your base ID, starts with "app")
//   AIRTABLE_TABLE_NAME=CompteurTempsReel  (the table name, exact match)
//
// Expected table structure in Airtable (one row, updated monthly):
//   Column "HoursDestroyed"   (Number) — heures de tâches répétitives détruites ce mois-ci
//   Column "RevenueGenerated" (Number) — $ USD de CA généré par les agents IA ce mois-ci
//   Column "ErrorsAvoided"    (Number) — erreurs humaines évitées grâce au CRM ce mois-ci
//   Column "Month"            (Text)   — ex: "2026-08"
//
// Why the API key lives here (server-side) and not in the site's
// JS files: an Airtable key placed in frontend code is visible to
// anyone who views the page source, and could be used to read or
// even edit your whole base. Keeping it here, read only from
// process.env, is what keeps it private.
// ============================================================

async function fetchFromAirtable() {
  const { AIRTABLE_API_KEY, AIRTABLE_BASE_ID, AIRTABLE_TABLE_NAME } = process.env;
  if (!AIRTABLE_API_KEY || !AIRTABLE_BASE_ID || !AIRTABLE_TABLE_NAME) return null;

  const url = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE_NAME)}?maxRecords=1&sort[0][field]=Month&sort[0][direction]=desc`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${AIRTABLE_API_KEY}` } });
  if (!res.ok) return null;
  const data = await res.json();
  const rec = data.records && data.records[0];
  if (!rec) return null;

  return {
    hoursDestroyed: Number(rec.fields.HoursDestroyed) || 0,
    revenueGenerated: Number(rec.fields.RevenueGenerated) || 0,
    errorsAvoided: Number(rec.fields.ErrorsAvoided) || 0,
    month: rec.fields.Month || new Date().toISOString().slice(0, 7),
    source: 'airtable',
  };
}

async function readLocal() {
  const row = (await db.query('SELECT * FROM stats WHERE id = 1')).rows[0] || { hours_destroyed: 0, revenue_generated: 0, errors_avoided: 0 };
  return {
    hoursDestroyed: Number(row.hours_destroyed) || 0,
    revenueGenerated: Number(row.revenue_generated) || 0,
    errorsAvoided: Number(row.errors_avoided) || 0,
    month: row.month,
    source: 'local',
  };
}

// Compteurs réels, calculés directement depuis l'activité en base — distincts des
// 3 compteurs ci-dessus (saisis à la main ou via Airtable, donc potentiellement
// approximatifs). Voir TODO_ECOSYSTEM.md, "Rendre la preuve publique visible dès
// qu'elle existe" : ceux-ci ne peuvent jamais afficher un chiffre inventé, ils
// comptent des lignes réelles, pas plus.
async function readRealCounts() {
  const [diagnostics, caseStudies] = await Promise.all([
    db.query(
      `SELECT (SELECT count(*) FROM neuro_closer_sessions WHERE status = 'qualified')
            + (SELECT count(*) FROM whatsapp_agent_sessions WHERE status = 'qualified') AS total`
    ),
    db.query(`SELECT count(*) AS total FROM case_studies WHERE published = true`),
  ]);
  return {
    realDiagnostics: Number(diagnostics.rows[0].total) || 0,
    caseStudiesPublished: Number(caseStudies.rows[0].total) || 0,
  };
}

router.get('/counters', ah(async (req, res) => {
  const cached = await cache.get(CACHE_KEY);
  if (cached) return res.json(cached);

  let data;
  try {
    data = await fetchFromAirtable();
  } catch (err) {
    // Airtable unreachable/misconfigured — fall through to local data rather than error out.
  }
  if (!data) data = await readLocal();

  Object.assign(data, await readRealCounts());

  await cache.set(CACHE_KEY, data, CACHE_TTL);
  res.json(data);
}));

// Manual update — used until Airtable is connected, or as a simple internal override.
// Protected by a shared secret (set STATS_ADMIN_SECRET as an env var) rather than
// full user auth, since this is an internal-only tool, not client-facing.
router.post('/counters', ah(async (req, res) => {
  const secret = req.headers['x-admin-secret'];
  if (!process.env.STATS_ADMIN_SECRET || secret !== process.env.STATS_ADMIN_SECRET) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const { hoursDestroyed, revenueGenerated, errorsAvoided } = req.body || {};
  await db.query(
    `INSERT INTO stats (id, hours_destroyed, revenue_generated, errors_avoided, month) VALUES (1,$1,$2,$3,$4)
     ON CONFLICT (id) DO UPDATE SET hours_destroyed = EXCLUDED.hours_destroyed,
       revenue_generated = EXCLUDED.revenue_generated, errors_avoided = EXCLUDED.errors_avoided, month = EXCLUDED.month`,
    [Number(hoursDestroyed) || 0, Number(revenueGenerated) || 0, Number(errorsAvoided) || 0, new Date().toISOString().slice(0, 7)]
  );
  await cache.del(CACHE_KEY);
  res.json({ ok: true });
}));

module.exports = router;
