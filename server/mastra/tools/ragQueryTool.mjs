// Outil RAG à isolation OBLIGATOIRE — volontairement PAS createVectorQueryTool()
// de @mastra/rag : ce dernier laisse le modèle construire lui-même ses filtres de
// métadonnées (enableFilter: true) à partir du langage naturel, ce qui en ferait une
// politique de sécurité que le LLM POURRAIT choisir de ne pas appliquer (erreur de
// raisonnement, prompt injection...). Ici, agencyId/clientId viennent du
// requestContext (posé par le serveur après authentification, voir routes.mjs),
// jamais des paramètres que l'outil expose au modèle — le modèle ne peut tout
// simplement pas les changer, quoi qu'on lui demande dans la conversation.
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { queryDocuments } from '../vectorStore.mjs';

export const ragQueryTool = createTool({
  id: 'rag_query',
  description:
    "Cherche dans les documents internes de l'agence/du client (tarifs, catalogue, offres) de quoi répondre à la question du visiteur sans improviser.",
  inputSchema: z.object({
    queryText: z.string().min(1).max(500).describe('La question ou le sujet à rechercher dans les documents internes.'),
  }),
  outputSchema: z.object({
    results: z.array(z.object({ text: z.string(), title: z.string().nullable(), score: z.number() })),
  }),
  execute: async ({ queryText }, { requestContext }) => {
    const agencyId = requestContext?.get('agencyId');
    const clientId = requestContext?.get('clientId') ?? null;

    if (!agencyId) {
      // Ne doit jamais arriver si routes.mjs est bien câblé — on refuse plutôt que
      // de chercher "sans filtre" (ce qui renverrait les documents de TOUTES les
      // agences, exactement la fuite qu'on veut empêcher).
      throw new Error('rag_query: agencyId manquant dans le requestContext — refus de chercher sans isolation.');
    }

    const matches = await queryDocuments({ agencyId, clientId, queryText, topK: 5 });
    return {
      results: matches.map(m => ({
        text: String(m.metadata?.text || ''),
        title: m.metadata?.title ?? null,
        score: m.score,
      })),
    };
  },
});
