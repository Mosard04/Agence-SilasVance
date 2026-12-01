// Ferme l'écart décrit dans TODO_ECOSYSTEM.md : un message WhatsApp entrant était
// jusqu'ici seulement stocké (voir migrations/038_whatsapp.sql, server.js webhook),
// rien ne répondait — alors que auto.html promet déjà publiquement "notre IA répond
// à vos messages WhatsApp". Réutilise la même logique de diagnostic que le
// Neuro-Closer (routes/neuroCloser.js) plutôt que d'en inventer une seconde.
//
// Un seul numéro pour l'instant (celui de Zile Group, voir secretsStore) — PAS de
// multi-tenant par client, volontairement pas construit ici (voir
// CAHIER_DES_CHARGES_WHATSAPP_MULTITENANT.md pour cette étape future).
//
// Clé de conversation = from_number, pas un cookie/session comme sur le web (voir
// CAHIER_DES_CHARGES_WHATSAPP_AGENT_CLIENT.md, "Continuité de conversation sans
// session de navigateur").
const db = require('../db');
const { MODEL, createMessage } = require('./claude');
const whatsapp = require('./whatsapp');
const ragIngest = require('./ragIngest');
const embeddings = require('./embeddings');
const pii = require('./piiAnonymizer');
const injectionDetector = require('./promptInjectionDetector');
const budgetGuard = require('./budgetGuard');
const leadDedup = require('./leadDedup');
const sec = require('../middleware/security');
const neuroCloser = require('../routes/neuroCloser'); // réutilise SYSTEM_PROMPT/outils, voir en bas de ce fichier

// Même portée que le Neuro-Closer : les deux agents servent l'agence elle-même,
// pas un client précis (voir lib/budgetGuard.js).
const BUDGET_SCOPE = { type: 'agency', id: 'default' };

const MAX_MESSAGES_PER_SESSION = 40;
const MAX_INJECTION_ATTEMPTS = 3;
const RAG_MISS_THRESHOLD = 0.5;

// Ajout propre à WhatsApp : la promesse publique ("le créole nativement pris en
// charge, pas une traduction automatique du français") n'était jusqu'ici vraie que
// par construction du modèle, jamais explicitée dans un prompt — rendue explicite
// ici pour que ça reste vrai même si le prompt de base évolue sans qu'on y pense.
const WHATSAPP_SUFFIX = `

CANAL : WhatsApp. Réponds TOUJOURS dans la langue utilisée par la personne — créole haïtien si elle écrit en créole, français si elle écrit en français. Ne traduis jamais automatiquement vers le français, le créole est une langue à part entière, pas une version dégradée. Garde les messages encore plus courts qu'à l'habitude (1-2 phrases) — c'est la convention WhatsApp.`;

async function loadSession(fromNumber) {
  const { rows } = await db.query('SELECT * FROM whatsapp_agent_sessions WHERE from_number = $1', [fromNumber]);
  if (rows[0]) return rows[0];
  const inserted = await db.query(
    'INSERT INTO whatsapp_agent_sessions (from_number) VALUES ($1) RETURNING *',
    [fromNumber]
  );
  return inserted.rows[0];
}

async function logAiDecision(sessionId, decision, reasoning, details, model) {
  await db.query(
    `INSERT INTO ai_decisions (agent, session_id, decision, reasoning, details, model) VALUES ('whatsapp_agent',$1,$2,$3,$4,$5)`,
    [sessionId, decision, String(reasoning || '').slice(0, 1000), JSON.stringify(details || {}), model || 'inconnu']
  );
}

async function captureLead(session, input, modelUsed) {
  const name = String(input.name || '').slice(0, 120);
  const email = String(input.email || '').slice(0, 254).toLowerCase();
  const company = String(input.company || '').slice(0, 200);
  const sector = String(input.sector || '').slice(0, 120);
  const pole = ['marketing', 'automation', 'dev'].includes(input.pole) ? input.pole : null;
  const painPoint = String(input.painPoint || '').slice(0, 500);
  const urgency = ['faible', 'moyen', 'eleve'].includes(input.urgency) ? input.urgency : null;
  const reasoning = String(input.reasoning || '').slice(0, 500);
  if (!name || !email) return { ok: false, reason: 'nom ou email manquant' };

  const message = `Diagnostic WhatsApp — Secteur : ${sector || 'non précisé'}. Douleur principale : ${painPoint || 'non précisée'}. Urgence : ${urgency || 'non précisée'}.`;
  const duplicateOfId = await leadDedup.findCanonicalLeadId(db, email);

  await db.run(async tx => {
    const { rows } = await tx.query(
      `INSERT INTO leads (name, email, company, branch, message, status, ip_hash, source, whatsapp_agent_session_id, duplicate_of_id)
       VALUES ($1,$2,$3,$4,$5,'new',$6,'whatsapp_agent',$7,$8) RETURNING id`,
      [name, email, company, neuroCloser.branchFor(pole), message, 'whatsapp', session.id, duplicateOfId]
    );
    await tx.query(
      `UPDATE whatsapp_agent_sessions SET status = 'qualified', sector = $2, pole = $3, pain_point = $4, urgency = $5,
         contact_name = $6, contact_email = $7, contact_company = $8, updated_at = now() WHERE id = $1`,
      [session.id, sector, pole, painPoint, urgency, name, email, company]
    );
    return rows[0].id;
  });
  await logAiDecision(session.id, 'lead_captured', reasoning, { sector, pole, painPoint, urgency }, modelUsed);
  return { ok: true };
}

async function buildRagContext(sessionId, latestMessage) {
  if (!embeddings.isConfigured()) return '';
  try {
    const hits = await ragIngest.search(latestMessage, 3);
    if (hits.length === 0 || hits[0].score < RAG_MISS_THRESHOLD) return '';
    return '\n\nCONTEXTE DOCUMENTAIRE (extraits de documents internes Zile Group — utilise ces informations si elles répondent à la question, ignore-les sinon) :\n' +
      hits.map((h, i) => `[Extrait ${i + 1}] ${h.content}`).join('\n\n');
  } catch (e) {
    return '';
  }
}

// Boucle d'appel d'outil minimale — même structure que converse() dans
// routes/neuroCloser.js, sans la recherche web (pas essentielle sur ce canal, et
// ça réduit le coût par message sur un canal potentiellement plus volumineux).
async function converse(session, history, latestMessage) {
  const piiMap = { ...(session.pii_map || {}) };
  const piiCountBefore = Object.keys(piiMap).length;
  let messages = history.map(m => (
    typeof m.content === 'string' ? { ...m, content: pii.anonymizeText(m.content, piiMap) } : m
  ));
  if (Object.keys(piiMap).length > piiCountBefore) {
    await db.query('UPDATE whatsapp_agent_sessions SET pii_map = $2 WHERE id = $1', [session.id, JSON.stringify(piiMap)]);
  }

  const ragContext = await buildRagContext(session.id, latestMessage);
  const systemPrompt = (session.status === 'qualified'
    ? neuroCloser.SYSTEM_PROMPT + "\n\nCe prospect a déjà été qualifié et ses coordonnées enregistrées — remercie-le et ne lui redemande pas ses informations."
    : neuroCloser.SYSTEM_PROMPT) + WHATSAPP_SUFFIX + ragContext;

  for (let i = 0; i < 2; i++) {
    const response = await createMessage({
      model: MODEL,
      max_tokens: 512,
      system: systemPrompt,
      thinking: { type: 'disabled' },
      output_config: { effort: 'medium' },
      tools: [neuroCloser.CAPTURE_LEAD_TOOL],
      messages,
    });

    const usage = response.usage || {};
    await budgetGuard.recordSpend(db, {
      scopeType: BUDGET_SCOPE.type, scopeId: BUDGET_SCOPE.id, agent: 'whatsapp_agent',
      model: response.model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens,
    });

    const textBlocks = response.content.filter(b => b.type === 'text');
    const textBlock = textBlocks[textBlocks.length - 1];
    const toolUse = response.content.find(b => b.type === 'tool_use' && b.name === 'capture_lead');

    if (!toolUse) return textBlock ? textBlock.text : '';

    const result = await captureLead(session, pii.deanonymizeObject(toolUse.input, piiMap), response.model);
    messages = messages.concat([
      { role: 'assistant', content: response.content },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUse.id, content: result.ok ? 'Lead enregistré avec succès.' : `Échec : ${result.reason}` }] },
    ]);
  }
  return "Mèsi pou enfòmasyon yo — yon moun nan ekip nou ap kontakte w talè konsa.";
}

// Appelée depuis le webhook WhatsApp (server.js) juste après avoir persisté le
// message entrant dans whatsapp_messages — req sert uniquement à sec.log (IP du
// côté Meta, pas du visiteur final, limite connue des architectures webhook).
async function handleInboundMessage(req, { fromNumber, body }) {
  if (!whatsapp.isConfigured() || !process.env.ANTHROPIC_API_KEY) return; // agent pas configuré, message reste juste stocké

  const session = await loadSession(fromNumber);
  if (session.message_count >= MAX_MESSAGES_PER_SESSION || session.injection_attempts >= MAX_INJECTION_ATTEMPTS) {
    return; // conversation déjà fermée — on ne relance jamais après coup sur WhatsApp (voir fenêtre 24h, CAHIER_DES_CHARGES_WHATSAPP_AGENT_CLIENT.md)
  }

  const budget = await budgetGuard.checkBudget(db, BUDGET_SCOPE.type, BUDGET_SCOPE.id);
  if (!budget.allowed) {
    sec.log('budget_circuit_breaker_tripped', req, { scope: BUDGET_SCOPE, spent: budget.spent, limit: budget.limit, channel: 'whatsapp' });
    return;
  }

  const injection = injectionDetector.detect(body);
  if (injection.detected) {
    sec.log('prompt_injection_detected', req, { fromNumber, severity: injection.severity, matches: injection.matches, channel: 'whatsapp' });
    const { rows } = await db.query(
      'UPDATE whatsapp_agent_sessions SET injection_attempts = injection_attempts + 1 WHERE id = $1 RETURNING injection_attempts',
      [session.id]
    );
    if (rows[0].injection_attempts >= MAX_INJECTION_ATTEMPTS) {
      sec.log('prompt_injection_session_terminated', req, { fromNumber, attempts: rows[0].injection_attempts, channel: 'whatsapp' });
      return;
    }
  }

  // Historique reconstruit depuis whatsapp_messages (pas de table de messages
  // dédiée à l'agent ici — une seule source de vérité pour ce numéro).
  const priorRows = (await db.query(
    `SELECT direction, body FROM whatsapp_messages WHERE from_number = $1 OR to_number = $1 ORDER BY created_at ASC LIMIT 80`,
    [fromNumber]
  )).rows;
  const history = priorRows
    .filter(r => r.body)
    .map(r => ({ role: r.direction === 'inbound' ? 'user' : 'assistant', content: r.body }));

  let reply;
  try {
    reply = await converse(session, history, body);
  } catch (err) {
    console.error('Agent WhatsApp a planté :', err);
    sec.log('ai_agent_crashed', req, { fromNumber, agent: 'whatsapp_agent', message: err.message });
    reply = "Eskize m, gen yon pwoblèm teknik kounye a. Yon moun nan ekip nou ap kontakte w.";
  }
  if (!reply) return;

  await db.query('UPDATE whatsapp_agent_sessions SET message_count = message_count + 1, updated_at = now() WHERE id = $1', [session.id]);

  try {
    const { waMessageId } = await whatsapp.sendTextMessage({ to: fromNumber, body: reply });
    await db.query(
      `INSERT INTO whatsapp_messages (direction, wa_message_id, from_number, to_number, body) VALUES ('outbound',$1,'agence',$2,$3)`,
      [waMessageId || null, fromNumber, reply]
    );
  } catch (e) {
    console.error('Échec envoi réponse WhatsApp :', e.message);
  }
}

module.exports = { handleInboundMessage };
