const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Every lookup below is scoped to req.user.clientId, so a logged-in client
// can only ever read their own rows — this is the row-level isolation
// described in the blueprint (Client A can never see Client B's data).
router.get('/data', requireAuth, ah(async (req, res) => {
  const clientId = req.user.clientId;

  const client = (await db.query('SELECT * FROM clients WHERE id = $1', [clientId])).rows[0];
  if (!client) return res.status(404).json({ error: 'client_not_found' });

  const projectRows = (await db.query('SELECT * FROM projects WHERE client_id = $1', [clientId])).rows;
  const projects = await Promise.all(projectRows.map(async p => ({
    ...p,
    deliverables: (await db.query('SELECT * FROM deliverables WHERE project_id = $1', [p.id])).rows,
  })));

  const calendar = (await db.query('SELECT * FROM calendar_items WHERE client_id = $1 ORDER BY date', [clientId])).rows;

  const rawStats = (await db.query('SELECT * FROM chatbot_stats WHERE client_id = $1', [clientId])).rows[0];
  const chatbotStats = rawStats
    ? { handled: rawStats.handled, avgReply: rawStats.avg_reply, satisfaction: rawStats.satisfaction }
    : { handled: 0, avgReply: '—', satisfaction: '—' };

  const invoices = (await db.query('SELECT * FROM invoices WHERE client_id = $1 ORDER BY due_date', [clientId])).rows;

  res.json({ client, projects, calendar, chatbotStats, invoices });
}));

module.exports = router;
