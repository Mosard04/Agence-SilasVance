const MOTS_CLES_ACHAT = [
  'prix', 'combien', 'abonnement', 'tarif', 'contrat', 
  'signer', 'élèves', 'eleves', 'rendez-vous', 'rdv', 
  'devis', 'payer', 'paiement', 'acheter', 'souscrire', 'ecole', 'école'
];

function sanitizeText(str, maxLength = 300) {
  if (!str) return 'Non précisé';
  return String(str)
    .replace(/[@<>`]/g, '') // Empêche les pings @everyone ou injections Markdown Discord
    .trim()
    .slice(0, maxLength);
}

async function vipEscalationMiddleware(req, res, next) {
  try {
    const body = req.body || {};
    const messageComplet = `${body.message || ''} ${body.besoin || ''} ${body.notes || ''} ${body.sujet || ''}`;
    const texteMinuscule = messageComplet.toLowerCase();

    const estProspectChaud = MOTS_CLES_ACHAT.some((mot) => texteMinuscule.includes(mot));

    if (estProspectChaud && process.env.DISCORD_VIP_WEBHOOK) {
      const nom = sanitizeText(body.name || body.nom || 'Prospect Anonyme', 80);
      const entreprise = sanitizeText(body.company || body.entreprise || body.ecole || 'Établissement / PME', 100);
      const contact = sanitizeText(body.email || body.phone || body.telephone || 'Voir Espace Admin', 100);
      const extrait = sanitizeText(messageComplet, 400);

      const payload = {
        username: 'Zile Group — Radar VIP',
        content: 
          `🚨 **ESCALADE VIP — INTENTION D'ACHAT DÉTECTÉE** 🚨\n` +
          `**Contact :** ${nom}\n` +
          `**Structure :** ${entreprise}\n` +
          `**Coordonnées :** ${contact}\n` +
          `**Message :** "${extrait}"\n` +
          `⚡ *Action : Contacter ce prospect immédiatement pour bloquer un créneau Zoom.*`
      };

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);

      // Envoi asynchrone sans bloquer la réponse au client
      fetch(process.env.DISCORD_VIP_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      })
        .catch((err) => console.error('⚠️ Erreur alerte Discord VIP :', err.message))
        .finally(() => clearTimeout(timeout));
    }
  } catch (error) {
    console.error('⚠️ Erreur middleware VIP :', error.message);
  }

  // Laisse toujours la requête continuer normalement vers routes/leads.js
  next();
}

module.exports = vipEscalationMiddleware;
