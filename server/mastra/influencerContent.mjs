// Rédaction d'un brouillon de publication pour une persona d'influenceur IA
// (cahier des charges, Pilier 4 : "gestion à distance de comptes d'influenceurs
// IA... pour toucher une audience mondiale"). Réutilise l'agent Neuro-Closer déjà
// déployé (pas un nouvel agent pour une seule tâche), instructions remplacées
// pour CET appel précis — même pattern que mastra/churnOutreach.mjs et
// mastra/b2bProspecting.mjs.
//
// L'agent REND SEULEMENT un texte de légende — il ne publie jamais rien
// lui-même (voir lib/influencerScheduler.js, lib/metaPublishing.js). Pas de
// génération d'image/vidéo ici : IMAGE_API_KEY/VIDEO_AI_KEY ne sont jamais
// branchées dans ce projet (voir .env.example) — seul le texte est réel.
const PLATFORM_STYLE = {
  facebook: 'Facebook : ton conversationnel, 2-4 phrases, peut inclure un lien ou une question à la communauté.',
  instagram: 'Instagram : légende qui accompagnerait une image/vidéo (décris implicitement ce que l\'image montrerait sans jamais dire "comme vous voyez sur la photo"), 2-3 phrases + 3-5 hashtags pertinents.',
  tiktok: 'TikTok : très court (1-2 phrases), punchy, langage familier, 3-5 hashtags, pensé pour accompagner une vidéo courte.',
  linkedin: 'LinkedIn : ton professionnel, structuré (accroche + développement + question ouverte), jamais familier.',
  x: 'X (Twitter) : 280 caractères MAXIMUM, percutant, 1-2 hashtags maximum.',
  youtube: 'YouTube : rédige un TITRE de vidéo (1 ligne, accrocheur, pas de clickbait mensonger) suivi de "---" puis une DESCRIPTION (3-5 phrases + 3-5 hashtags) — la vidéo elle-même reste à produire et uploader par l\'admin, ce texte accompagne juste l\'upload.',
};

function instructionsFor(platform, niche, voice) {
  return `Tu rédiges une publication pour "${niche}", une persona d'influenceur IA sur ${platform}, gérée à distance par une agence pour toucher une audience internationale.

PERSONNALITÉ/TON DE CETTE PERSONA : ${voice || 'chaleureux et accessible, sans précision supplémentaire fournie'}.
FORMAT ATTENDU POUR CETTE PLATEFORME : ${PLATFORM_STYLE[platform] || PLATFORM_STYLE.facebook}

RÈGLES :
- N'invente jamais de chiffres, partenariats ou événements précis qui n'existent pas.
- N'affirme jamais être un humain si on te le demande directement dans le contenu — mais rien n'oblige à le préciser spontanément.
- Ne mentionne jamais Zile Group, l'agence, ni le fait qu'un algorithme a généré ce texte — ça casserait la persona.
- Réponds UNIQUEMENT avec le texte de la publication, prêt à copier-coller — pas de préambule, pas de guillemets autour, pas d'explication.`;
}

export async function draftInfluencerPost(mastra, { name, niche, voice, platform }) {
  const agent = mastra.getAgent('neuro-closer');
  const prompt = `Persona : ${name}\nNiche : ${niche}\nRédige la prochaine publication maintenant.`;
  const result = await agent.generate(prompt, { instructions: instructionsFor(platform, niche, voice) });
  return { caption: result.text.trim(), usage: result.usage || {} };
}
