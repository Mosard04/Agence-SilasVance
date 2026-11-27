const PDFDocument = require('pdfkit');

// Contenu templaté, pas généré par le LLM : un document qui a l'air officiel ne
// doit jamais contenir une phrase inventée par l'agent (même principe que pour le
// mot de passe temporaire du Gatekeeper — ce qui est transactionnel/officiel est
// composé par le serveur, jamais par le modèle). Les champs variables viennent
// uniquement des données structurées capturées par l'outil capture_lead.
const POLE_LABELS = {
  marketing: 'Marketing',
  automation: 'Automatisation IA & CRM',
  dev: 'Développement Web, App & No-Code',
};

const URGENCY_LABELS = {
  faible: 'Faible',
  moyen: 'Moyenne',
  eleve: 'Élevée',
};

function renderDiagnosticPdf(res, { contactName, company, sector, pole, painPoint, urgency, createdAt }) {
  const doc = new PDFDocument({ margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  const safeFilename = String(contactName || 'diagnostic').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9_-]/g, '_');
  res.setHeader('Content-Disposition', `attachment; filename="Diagnostic_Zile_Group_${safeFilename}.pdf"`);
  doc.pipe(res);

  doc.fontSize(16).text('ZILE GROUP — DIAGNOSTIC PERSONNALISÉ', { align: 'center' });
  doc.fontSize(10).text("Généré par l'Agent Neuro-Closer — Marketing, Automatisation IA & CRM, Développement", { align: 'center' });
  doc.moveDown(1.5);

  doc.fontSize(12).text(`Préparé pour : ${contactName || 'Contact'}${company ? ' — ' + company : ''}`);
  doc.text(`Secteur d'activité : ${sector || 'Non précisé'}`);
  doc.text(`Pôle concerné : ${POLE_LABELS[pole] || 'À déterminer'}`);
  doc.text(`Date : ${new Date(createdAt || Date.now()).toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })}`);
  doc.moveDown(1.5);

  doc.fontSize(13).text('1. CONSTAT');
  doc.moveDown(0.5);
  doc.fontSize(11).text(
    painPoint || "Un besoin a été identifié lors de l'entretien, à préciser avec notre équipe.",
    { align: 'justify' }
  );
  doc.moveDown(1.5);

  doc.fontSize(13).text("2. NIVEAU D'URGENCE PERÇU");
  doc.moveDown(0.5);
  doc.fontSize(11).text(URGENCY_LABELS[urgency] || 'À évaluer', { align: 'justify' });
  doc.moveDown(1.5);

  doc.fontSize(13).text('3. PROCHAIN PAS RECOMMANDÉ');
  doc.moveDown(0.5);
  doc.fontSize(11).text(
    `Nous proposons un appel de 15 minutes pour approfondir ce diagnostic et évaluer les modalités d'un accompagnement sur le pôle ${POLE_LABELS[pole] || 'identifié'}.`,
    { align: 'justify' }
  );

  doc.moveDown(2);
  doc.fontSize(9).text('Document généré automatiquement par Zile Group (contact@zilegroup.com) à partir des informations fournies lors de l\'entretien.', { align: 'center' });

  doc.end();
}

module.exports = { renderDiagnosticPdf };
