// Routes HTTP du pipeline Mastra : ingestion RAG + conversation agent — montées
// sur l'app Express EXISTANTE (pas de serveur séparé), protégées par notre propre
// middleware d'authentification/isolation multi-tenant (requireAgencyAuth), pas par
// le système d'auth interne de Mastra (createAuthMiddleware) qui ne connaît rien à
// nos agences/clients.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import multer from 'multer';
import { z } from 'zod';
import { RequestContext } from '@mastra/core/request-context';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// pdf-parse expose un "exports" map moderne sans condition par défaut exploitable
// en ESM — require() via createRequire() est la façon fiable de l'utiliser ici,
// identique à ce que fait déjà routes/admin.js (CommonJS) pour le RAG existant.
const require = createRequire(import.meta.url);
const { PDFParse } = require('pdf-parse');

import db from '../db.js';
import agencyAuthModule from '../middleware/agencyAuth.js';
import asyncRoute from '../lib/asyncRoute.js';
import sec from '../middleware/security.js';
import pii from '../lib/piiAnonymizer.js';
import injectionDetector from '../lib/promptInjectionDetector.js';
import budgetGuard from '../lib/budgetGuard.js';
import embeddingsModule from '../lib/embeddings.js';
import { ingestDocument } from './vectorStore.mjs';

const embeddingsConfigured = () => embeddingsModule.isConfigured();

const ah = asyncRoute;
const { requireAgencyAuth } = agencyAuthModule;

const RAG_UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'mastra-rag');
fs.mkdirSync(RAG_UPLOAD_DIR, { recursive: true, mode: 0o750 });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, RAG_UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.pdf'),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype === 'application/pdf'),
});

// Le type annoncé par le navigateur est falsifiable : on vérifie l'en-tête réel du
// fichier (même garde-fou que le RAG existant, voir routes/admin.js).
function isPdfFile(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(5);
  const n = fs.readSync(fd, buf, 0, 5, 0);
  fs.closeSync(fd);
  return n >= 5 && buf.toString('latin1', 0, 4) === '%PDF';
}

const ChatSchema = z.object({
  threadId: z.string().min(1).max(100),
  message: z.string().min(1).max(2000),
});

// Portée budgétaire DÉDIÉE à cet agent Mastra (pas 'agency'/'default' comme les
// agents natifs — voir lib/budgetGuard.js) : un dépassement ici ne coupe pas le
// Neuro-Closer "natif" existant, et vice versa.
const BUDGET_SCOPE = { type: 'agency', id: 'mastra-neuro-closer' };
const MAX_INJECTION_ATTEMPTS = 3;

export function mountMastraRoutes(app, mastra) {
  // ---- Ingestion RAG : un document PDF par agence (et optionnellement par client) ----
  app.post('/api/rag/ingest', requireAgencyAuth, upload.single('file'), ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'missing_file' });
    const cleanup = () => fs.unlink(req.file.path, () => {});

    if (!isPdfFile(req.file.path)) {
      cleanup();
      return res.status(400).json({ error: 'invalid_file_type', message: 'Le fichier ne ressemble pas à un vrai PDF.' });
    }
    if (!embeddingsConfigured()) {
      cleanup();
      return res.status(503).json({ error: 'rag_not_configured', message: "VOYAGE_API_KEY n'est pas configurée — voir server/.env.example." });
    }

    const title = String((req.body || {}).title || req.file.originalname).slice(0, 150);

    try {
      const parser = new PDFParse({ data: fs.readFileSync(req.file.path) });
      const extracted = await parser.getText();
      await parser.destroy();
      const text = extracted.text.replace(/-- \d+ of \d+ --/g, ' ');

      const docRow = await db.run(async tx => {
        const { rows } = await tx.query(
          `INSERT INTO mastra_rag_documents (agency_id, client_id, title, filename) VALUES ($1,$2,$3,$4) RETURNING id`,
          [req.agencyId, req.clientId, title, req.file.filename]
        );
        return rows[0];
      });

      const result = await ingestDocument({ agencyId: req.agencyId, clientId: req.clientId, documentId: docRow.id, title, text });
      await db.query('UPDATE mastra_rag_documents SET chunk_count = $2 WHERE id = $1', [docRow.id, result.chunkCount]);

      sec.log('mastra_rag_document_ingested', req, { agencyId: req.agencyId, clientId: req.clientId, documentId: docRow.id, chunkCount: result.chunkCount });
      res.status(201).json({ ok: true, documentId: docRow.id, chunkCount: result.chunkCount });
    } catch (err) {
      cleanup();
      if (err.code === 'empty_document') return res.status(400).json({ error: 'empty_document', message: "Aucun texte extrait de ce PDF (scanné sans OCR ?)." });
      throw err;
    }
  }));

  // ---- Conversation avec l'agent Neuro-Closer (Mastra) ----
  app.post('/api/agents/neuro-closer/message', requireAgencyAuth, ah(async (req, res) => {
    const parsed = ChatSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const { threadId, message } = parsed.data;

    // Coupe-circuit budgétaire : vérifié AVANT l'appel, pas après (voir lib/budgetGuard.js).
    const budget = await budgetGuard.checkBudget(db, BUDGET_SCOPE.type, BUDGET_SCOPE.id);
    if (!budget.allowed) {
      sec.log('budget_circuit_breaker_tripped', req, { scope: BUDGET_SCOPE, spent: budget.spent, limit: budget.limit });
      return res.status(503).json({ error: 'budget_exceeded', reply: "L'agent n'est pas disponible pour le moment." });
    }

    // Détection de prompt injection — indépendante du jugement du modèle (voir
    // lib/promptInjectionDetector.js). Compteur tenu dans mastra_rag_documents ?
    // Non : cet agent est sans état de session maison (Mastra gère son historique
    // lui-même) — on journalise chaque tentative mais on ne bloque qu'au-delà d'un
    // seuil PAR THREAD, suivi ici en mémoire de processus (acceptable : un attaquant
    // qui relance le process perd son compteur, mais perd alors aussi tout son
    // historique de conversation Mastra avec lui).
    const injection = injectionDetector.detect(message);
    if (injection.detected) {
      sec.log('prompt_injection_detected', req, { threadId, severity: injection.severity, matches: injection.matches });
      const count = (injectionCounts.get(threadId) || 0) + 1;
      injectionCounts.set(threadId, count);
      if (count >= MAX_INJECTION_ATTEMPTS) {
        sec.log('prompt_injection_session_terminated', req, { threadId, attempts: count });
        return res.status(429).json({ error: 'conversation_too_long', reply: "Cette conversation a atteint sa limite — contactez-nous directement." });
      }
    }

    // Anonymisation PII avant l'appel au LLM — jetons stables par thread, jamais
    // envoyés au modèle en clair (voir lib/piiAnonymizer.js).
    const piiMap = piiMapsByThread.get(threadId) || {};
    const anonymizedMessage = pii.anonymizeText(message, piiMap);
    piiMapsByThread.set(threadId, piiMap);

    // Construit nous-mêmes le RequestContext (pas d'adaptateur @mastra/express ici) —
    // c'est la SEULE façon dont agencyId/clientId atteignent l'outil RAG, jamais via
    // un paramètre que le modèle pourrait fournir lui-même (voir tools/ragQueryTool.mjs).
    const requestContext = new RequestContext();
    requestContext.set('agencyId', req.agencyId);
    requestContext.set('clientId', req.clientId);

    const agent = mastra.getAgent('neuro-closer');

    let text;
    try {
      const result = await agent.generate(anonymizedMessage, {
        threadId,
        resourceId: `agency:${req.agencyId}:client:${req.clientId || 'shared'}`,
        requestContext,
      });
      text = result.text;

      const usage = result.usage || {};
      await budgetGuard.recordSpend(db, {
        scopeType: BUDGET_SCOPE.type, scopeId: BUDGET_SCOPE.id, agent: 'mastra_neuro_closer',
        model: 'claude-sonnet-5', inputTokens: usage.promptTokens, outputTokens: usage.completionTokens,
      });
    } catch (err) {
      console.error('Agent Mastra Neuro-Closer a planté :', err);
      sec.log('ai_agent_crashed', req, { threadId, agent: 'mastra_neuro_closer', message: err.message });
      text = "Désolé, je rencontre un problème technique en ce moment. Contactez-nous directement.";
    }

    // Restitue les vraies valeurs (le modèle n'a vu que des jetons) avant d'envoyer
    // la réponse au visiteur — jamais l'inverse.
    const reply = pii.deanonymizeObject({ text }, piiMap).text;
    res.json({ reply });
  }));
}

// État en mémoire de processus, par thread — volontairement PAS en base : ni le
// compteur de tentatives d'injection ni la correspondance PII n'ont besoin de
// survivre à un redémarrage (voir commentaires ci-dessus).
const injectionCounts = new Map();
const piiMapsByThread = new Map();
