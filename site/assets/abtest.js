// A/B testing de texte/CTA (voir server/routes/pageVariants.js) — PAS un
// editeur visuel : applique de simples remplacements de texte sur les
// elements marques data-ab="cle" dans la page HTML statique existante.
// La cle de page est deduite de l'URL (ex: /devis.html -> "devis") - jamais
// une variable globale posee par un <script> inline, qui serait bloque par
// la CSP stricte du site (script-src 'self', aucun inline autorise).
// Pour marquer une conversion (ex: soumission de formulaire reussie), appeler
// window.abConvert() depuis le script externe de la page.
//
// Attend DOMContentLoaded et s'enregistre APRES assets/i18n.js (charge avant
// ce fichier dans chaque page) : ses remplacements de texte s'appliquent donc
// toujours APRES applyLang(), jamais ecrases par un changement de langue.
document.addEventListener("DOMContentLoaded", async function () {
  const pageKey = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";

  try {
    const res = await fetch(`/api/page-variants/${pageKey}/assign`, { credentials: "include" });
    if (!res.ok) return;
    const { overrides } = await res.json();
    if (!overrides) return;
    Object.entries(overrides).forEach(([key, text]) => {
      document.querySelectorAll(`[data-ab="${key}"]`).forEach(el => { el.textContent = text; });
    });
  } catch { /* degradation silencieuse : la page garde son texte par defaut */ }

  window.abConvert = function () {
    fetch(`/api/page-variants/${pageKey}/convert`, { method: "POST", credentials: "include" }).catch(() => {});
  };
});
