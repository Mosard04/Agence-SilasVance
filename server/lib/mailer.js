// Envoi réel d'email sortant (SMTP_HOST/SMTP_USER/SMTP_PASS, voir .env.example) —
// seul point du projet où un agent IA peut réellement ENVOYER quelque chose à un
// tiers plutôt que produire un brouillon à copier/coller à la main (relance
// désabonnement, Gatekeeper...). Toujours déclenché par un clic admin explicite
// après relecture du brouillon (voir routes/admin.js, POST /b2b-outreach/:id/send)
// — jamais depuis le balayage automatique lui-même (voir lib/b2bProspectingScheduler.js).
//
// Sans SMTP_HOST configuré : dégradation propre, même principe que VOYAGE_API_KEY/
// DISCORD_*_WEBHOOK absents ailleurs dans ce projet — rien ne plante, l'appelant
// reçoit juste { sent: false, reason: 'smtp_not_configured' } et peut le signaler
// à l'admin (le brouillon reste visible pour copier/coller manuellement).
let nodemailer;
try { nodemailer = require('nodemailer'); } catch { nodemailer = null; }

function isConfigured() {
  return !!(nodemailer && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let cachedTransporter = null;
function getTransporter() {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return cachedTransporter;
}

async function sendEmail({ to, subject, text }) {
  if (!isConfigured()) return { sent: false, reason: 'smtp_not_configured' };
  try {
    const info = await getTransporter().sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

module.exports = { isConfigured, sendEmail };
