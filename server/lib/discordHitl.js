// Human-in-the-Loop via Discord — une alerte avec deux boutons [Approuver] /
// [Modifier] avant qu'une action critique de l'IA (ici : créer un compte Créateur
// Élite) ne s'exécute vraiment.
//
// Honnêteté technique : ce sont des boutons "Link" (style 5), pas de vrais
// composants interactifs Discord. De vrais boutons interactifs demanderaient une
// Application Discord enregistrée (bot token, clé publique, vérification de
// signature, endpoint HTTPS public joignable par Discord) — une app tierce
// complète à créer. Un simple webhook entrant (déjà le même mécanisme que
// middleware/vipEscalation.js) peut envoyer des boutons-liens non-interactifs en
// ajoutant ?with_components=true à l'URL — le clic ouvre juste une URL classique
// de ton serveur, qui applique la décision. Expérience quasi identique pour toi
// (un message Discord avec deux boutons cliquables), sans compte tiers à créer.
async function sendApprovalRequest(webhookUrl, { applicationId, approveUrl, modifyUrl, summary }) {
  if (!webhookUrl) return;
  const payload = {
    username: 'Zile Group — Gatekeeper',
    content:
      `🪐 **CANDIDATURE À VALIDER — Réseau Créateurs Élite** 🪐\n` +
      `${summary}\n` +
      `⚡ *Le compte ne sera créé qu'après ta décision ci-dessous.*`,
    components: [{
      type: 1,
      components: [
        { type: 2, style: 5, label: '✅ Approuver', url: approveUrl },
        { type: 2, style: 5, label: '✏️ Modifier manuellement', url: modifyUrl },
      ],
    }],
  };
  try {
    await fetch(`${webhookUrl}?with_components=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('⚠️ Erreur alerte Discord HITL :', err.message);
  }
}

// Approbation d'une action réelle sur le compte pub d'un client (pause/reprise/budget) —
// mêmes boutons-liens que sendApprovalRequest, vocabulaire adapté (Approuver/Rejeter,
// pas Modifier) et le rappel explicite qu'un clic "Approuver" dépense/modifie pour de vrai.
async function sendAdActionApproval(webhookUrl, { summary, approveUrl, rejectUrl }) {
  if (!webhookUrl) return;
  const payload = {
    username: 'Zile Group — Actions Publicitaires',
    content:
      `📉 **ACTION À APPROUVER — Compte publicitaire client** 📉\n` +
      `${summary}\n` +
      `⚠️ *Approuver exécute immédiatement l'action sur le compte Meta du client.*`,
    components: [{
      type: 1,
      components: [
        { type: 2, style: 5, label: '✅ Approuver', url: approveUrl },
        { type: 2, style: 5, label: '❌ Rejeter', url: rejectUrl },
      ],
    }],
  };
  try {
    await fetch(`${webhookUrl}?with_components=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('⚠️ Erreur alerte Discord action publicitaire :', err.message);
  }
}

async function sendDecisionConfirmation(webhookUrl, content) {
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Zile Group — Gatekeeper', content }),
    });
  } catch (err) {
    console.error('⚠️ Erreur confirmation Discord HITL :', err.message);
  }
}

module.exports = { sendApprovalRequest, sendAdActionApproval, sendDecisionConfirmation };
