// Types de fichiers autorisés dans le coffre documentaire (routes/documents.js,
// routes/admin.js) — jamais confiance dans le Content-Type déclaré par le
// navigateur ni dans l'extension du nom de fichier : on relit les premiers
// octets réels et on vérifie qu'ils correspondent à la signature attendue pour
// le type annoncé (même principe que le sniffing vidéo dans routes/videos.js).
const fs = require('fs');

function readHead(filePath, n) {
  const fd = fs.openSync(filePath, 'r');
  const b = Buffer.alloc(n);
  const read = fs.readSync(fd, b, 0, n, 0);
  fs.closeSync(fd);
  return b.slice(0, read);
}

function isPdf(filePath) { return readHead(filePath, 4).toString('latin1') === '%PDF'; }
function isPng(filePath) { const b = readHead(filePath, 4); return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47; }
function isJpg(filePath) { const b = readHead(filePath, 3); return b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF; }
// Formats Office modernes (docx/xlsx/pptx) et .zip sont tous des conteneurs ZIP —
// distinguer precisement lequel demanderait d'ouvrir l'archive ; on vérifie ici
// seulement que c'est bien un conteneur ZIP valide (signature PK), l'extension
// affichée reste celle déclarée (purement cosmétique : le fichier est de toute
// façon toujours servi en téléchargement forcé, jamais exécuté ni interprété).
function isZip(filePath) {
  const b = readHead(filePath, 4);
  return (b[0] === 0x50 && b[1] === 0x4B && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07));
}
// Texte brut/CSV : pas de signature magique fiable — on vérifie juste l'absence
// d'octet nul dans les premiers Ko, signe quasi-certain d'un fichier binaire
// déguisé en texte.
function isLikelyText(filePath) {
  const b = readHead(filePath, 4096);
  return !b.includes(0);
}

const ALLOWED_DOCS = {
  'application/pdf': { ext: 'pdf', check: isPdf },
  'image/png': { ext: 'png', check: isPng },
  'image/jpeg': { ext: 'jpg', check: isJpg },
  'application/zip': { ext: 'zip', check: isZip },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', check: isZip },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: 'xlsx', check: isZip },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { ext: 'pptx', check: isZip },
  'text/csv': { ext: 'csv', check: isLikelyText },
  'text/plain': { ext: 'txt', check: isLikelyText },
};

const DOC_MIME_BY_EXT = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv', txt: 'text/plain',
};

// Retourne l'extension réelle si le contenu correspond au type déclaré, sinon null.
function sniffDoc(filePath, expected) {
  if (!expected) return null;
  return expected.check(filePath) ? expected.ext : null;
}

module.exports = { ALLOWED_DOCS, DOC_MIME_BY_EXT, sniffDoc };
