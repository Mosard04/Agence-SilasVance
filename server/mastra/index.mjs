// Point d'entrée du pipeline Mastra — appelé une seule fois au démarrage depuis
// server.js (CommonJS) via import() dynamique, puisque les packages @mastra/* sont
// ESM-only et ce projet n'a pas de build step ("type": "module" absent de
// package.json, volontairement : zéro étape de compilation pour le reste du code).
//
// PAS de @mastra/express ici : son adaptateur MastraServer exige Express 5 en
// peer-dependency stricte, alors que tout ce projet (CSRF, helmet, rate limiting)
// est bâti et testé sur Express 4 — migrer aurait été un chantier à part entière,
// non demandé. On construit donc l'Agent et le RequestContext directement via
// @mastra/core, montés à la main sur les routes Express 4 existantes (routes.mjs).
import { Mastra } from '@mastra/core';
import { neuroCloserAgent } from './agents/neuroCloserAgent.mjs';
import { mountMastraRoutes } from './routes.mjs';
import { getStorage } from './vectorStore.mjs';

export async function mountMastra(app) {
  // Même PostgresStore (même pool) que celui utilisé par la mémoire de l'agent —
  // sans ça, Mastra retombe sur un stockage en mémoire pour ses propres données
  // internes (non durable, perdu à chaque redémarrage).
  const mastra = new Mastra({ agents: { 'neuro-closer': neuroCloserAgent }, storage: getStorage() });

  mountMastraRoutes(app, mastra);

  console.log('  🧠 Mastra monté (sans @mastra/express, Express 4 natif) : POST /api/rag/ingest, POST /api/agents/neuro-closer/message');
  return mastra;
}
