// Publication organique réelle sur une Page Facebook (Graph API) — distinct de
// lib/metaAds.js qui gère les INSIGHTS et le budget publicitaire, pas la
// publication de contenu. Même base d'API, permission différente ("pages_manage_posts"
// au lieu de "ads_management"), donc un token différent à obtenir côté Meta.
//
// Honnêteté technique : l'API Graph de Meta ne publie JAMAIS de texte seul sur
// Instagram (toute publication Instagram exige une image/vidéo hébergée à une
// URL publique, via un processus en 2 étapes création-de-conteneur puis
// publication) — ce fichier ne couvre donc QUE Facebook (page de statut,
// texte seul accepté). Publier sur Instagram demanderait de générer une image
// d'abord (IMAGE_API_KEY, jamais branchée dans ce projet, voir .env.example).
const GRAPH_VERSION = 'v27.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

class MetaPublishError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'MetaPublishError';
    this.code = code;
  }
}

// Publie un statut texte sur une Page Facebook — retourne l'ID du post créé
// (ex: "123456789_987654321"), à conserver pour traçabilité (external_post_id).
async function postToFacebookPage(pageId, pageAccessToken, message) {
  const res = await fetch(`${GRAPH_BASE}/${pageId}/feed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ message, access_token: pageAccessToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const err = body.error || {};
    throw new MetaPublishError(err.message || `Erreur Meta API (HTTP ${res.status})`, err.code);
  }
  return body.id;
}

module.exports = { postToFacebookPage, MetaPublishError, GRAPH_VERSION };
