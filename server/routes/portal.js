const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Every lookup below is scoped to req.user.clientId, so a logged-in client
// can only ever read their own rows — this is the row-level isolation
// described in the blueprint (Client A can never see Client B's data).
router.get('/data', requireAuth, (req, res) => {
  const clientId = req.user.clientId;

  const client = db.get('clients').find({ id: clientId }).value();
  if (!client) return res.status(404).json({ error: 'client_not_found' });

  const projects = db.get('projects').filter({ client_id: clientId }).value().map(p => ({
    ...p,
    deliverables: db.get('deliverables').filter({ project_id: p.id }).value(),
  }));

  const calendar = db.get('calendar_items').filter({ client_id: clientId }).sortBy('date').value();

  const rawStats = db.get('chatbot_stats').find({ client_id: clientId }).value();
  const chatbotStats = rawStats
    ? { handled: rawStats.handled, avgReply: rawStats.avg_reply, satisfaction: rawStats.satisfaction }
    : { handled: 0, avgReply: '—', satisfaction: '—' };

  const invoices = db.get('invoices').filter({ client_id: clientId }).sortBy('due_date').value();

  res.json({ client, projects, calendar, chatbotStats, invoices });
});

module.exports = router;
