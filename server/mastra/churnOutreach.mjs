// Rédaction d'un message de suivi par l'agent Mastra quand un client FRANCHIT le
// seuil de risque de désabonnement (voir lib/churnRisk.js, lib/churnScheduler.js).
//
// Réutilise l'agent Neuro-Closer déjà déployé (pas un nouvel agent pour une seule
// tâche) avec des instructions remplacées pour CET appel précis — Mastra permet
// de surcharger "instructions" par génération sans créer une autre instance
// d'Agent (voir Agent.generate options). Portée agencyId=1 ("Zile Group") : ce
// sont les propres clients de l'agence, pas ceux d'une agence locataire tierce.
//
// Important : l'agent REND SEULEMENT le texte — il n'envoie jamais rien lui-même.
// Aucun canal d'envoi réel n'existe dans ce projet (voir server/.env.example,
// SMTP_* jamais branché) ; le brouillon part dans client_outreach_log pour
// relecture humaine, même principe que le Human-in-the-Loop Discord déjà en place.
const OUTREACH_INSTRUCTIONS = `Tu rédiges un message de suivi pour un client EXISTANT d'une agence de marketing/automatisation, jugé "à risque de désabonnement" par des signaux internes (factures en retard, projets inactifs, pas de rendez-vous prévu).

TON : chaleureux, pas alarmiste, jamais mentionner le "score de risque" ni l'outil interne qui a déclenché ce message — le client ne doit jamais savoir qu'un algorithme l'a signalé.
CONTENU : reconnaît la relation, propose soit un geste concret (ex: un point d'avancement) soit un appel de 15 minutes, reste bref (4-6 phrases), signe au nom de l'équipe Zile Group.
INTERDIT : ne mentionne jamais une facture en retard de façon culpabilisante — si c'est un des signaux, reste sur "faire un point ensemble", pas une relance de paiement déguisée.
Réponds uniquement avec le texte du message, prêt à copier-coller — pas de préambule, pas d'explication.`;

export async function draftOutreachMessage(mastra, { clientName, score, factors }) {
  const agent = mastra.getAgent('neuro-closer');
  const factorList = factors.map(f => `- ${f.label}`).join('\n') || '(aucun facteur spécifique détaillé)';
  const prompt = `Client : ${clientName}\nSignaux détectés :\n${factorList}\n\nRédige le message de suivi maintenant.`;

  const result = await agent.generate(prompt, { instructions: OUTREACH_INSTRUCTIONS });
  return result.text.trim();
}
