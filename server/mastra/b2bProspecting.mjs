// Rédaction d'un cold-email B2B par l'agent Mastra (cahier des charges : Pilier 2
// "Pôle Digital, Prospection B2B & CRM", Étape 3 "automatiser la prospection").
//
// Réutilise l'agent Neuro-Closer déjà déployé (pas un nouvel agent pour une seule
// tâche), instructions remplacées pour CET appel précis — même pattern que
// mastra/churnOutreach.mjs. Différence de ton assumée : churnOutreach.mjs s'adresse
// à un client EXISTANT (chaleureux, jamais mentionner l'alerte interne) ; ici le
// destinataire n'a JAMAIS entendu parler de Zile Group (froid, bref, se présente).
//
// L'agent REND SEULEMENT texte (objet + corps) — il n'envoie jamais rien lui-même.
// Voir lib/mailer.js pour l'envoi réel (toujours déclenché par un clic admin après
// relecture), lib/b2bProspectingScheduler.js pour la cadence de relance.
const FIRST_CONTACT_INSTRUCTIONS = `Tu rédiges un COLD EMAIL B2B pour Zile Group, une agence de communication/marketing & automatisation IA basée en Haïti, qui cible cette entreprise pour la toute première fois — le destinataire n'a jamais entendu parler de Zile Group.

TON : professionnel, direct, bref (5-8 phrases). Pas de superlatifs ("meilleure agence", "révolutionnaire") — des faits concrets (ex: trilinguisme français/anglais/créole, coûts compétitifs, expertise marketing digital + automatisation).
STRUCTURE : (1) une ligne d'accroche liée au secteur/pays du destinataire (pas générique), (2) une phrase sur ce que fait Zile Group concrètement et pourquoi ça peut l'intéresser LUI précisément, (3) une proposition claire et à faible friction (ex: "un appel de 15 minutes" ou "un audit gratuit de votre présence digitale actuelle"), (4) signature au nom de l'équipe Zile Group.
INTERDIT : ne jamais inventer de résultats chiffrés précis ("+300% de ventes") sans qu'ils soient fournis — rester sur des capacités réelles, pas des promesses vérifiables fausses. Ne jamais faire culpabiliser ("votre présence digitale est mauvaise") — rester constructif.
Réponds EXACTEMENT sous cette forme, rien d'autre avant ni après :
OBJET: <une ligne, concis, jamais "Proposition de collaboration" ou autre formule vague>
MESSAGE:
<corps de l'email, prêt à copier-coller>`;

const FOLLOWUP_INSTRUCTIONS = (step) => `Tu rédiges une RELANCE (tentative n°${step}) d'un cold email B2B déjà envoyé à cette entreprise, restée sans réponse, pour Zile Group (agence de communication/marketing & automatisation IA basée en Haïti).

TON : encore plus bref que le premier message (3-5 phrases), jamais insistant ni culpabilisant ("vous n'avez pas répondu" est interdit). Fais comme si tu "remontais" le sujet avec un angle légèrement différent du premier message (ex: un autre angle de valeur, ou juste une question ouverte simple) plutôt que de répéter la même chose.
STRUCTURE : reconnaît brièvement qu'on s'est déjà écrit (sans reproche), apporte un angle ou une info supplémentaire, referme avec la même proposition à faible friction (appel de 15 minutes).
INTERDIT : ne jamais mentionner de "relance automatique" ou d'outil interne — ça doit se lire comme écrit par une personne qui garde le sujet en tête.
Réponds EXACTEMENT sous cette forme, rien d'autre avant ni après :
OBJET: <une ligne, différente de "Relance : ..." générique>
MESSAGE:
<corps de l'email, prêt à copier-coller>`;

function parseSubjectAndBody(text) {
  const match = /OBJET:\s*(.+?)\s*\n+MESSAGE:\s*\n?([\s\S]+)/i.exec(text.trim());
  if (match) return { subject: match[1].trim().slice(0, 200), body: match[2].trim() };
  // Repli : le modèle n'a pas suivi le format — on garde tout comme corps plutôt
  // que d'échouer, avec un objet générique honnête (pas inventé comme "parfait").
  return { subject: 'Zile Group — prise de contact', body: text.trim() };
}

export async function draftColdEmail(mastra, { companyName, contactName, sector, country, sequenceStep }) {
  const agent = mastra.getAgent('neuro-closer');
  const greeting = contactName ? `À l'attention de ${contactName}` : '(pas de contact nommé — s\'adresser à l\'entreprise)';
  const prompt = `Entreprise ciblée : ${companyName}\n${greeting}\nSecteur : ${sector || 'non précisé'}\nPays : ${country || 'non précisé'}\n\nRédige ${sequenceStep > 1 ? `la relance n°${sequenceStep}` : "le premier message"} maintenant.`;

  const result = await agent.generate(prompt, {
    instructions: sequenceStep > 1 ? FOLLOWUP_INSTRUCTIONS(sequenceStep) : FIRST_CONTACT_INSTRUCTIONS,
  });
  return { ...parseSubjectAndBody(result.text), usage: result.usage || {} };
}
