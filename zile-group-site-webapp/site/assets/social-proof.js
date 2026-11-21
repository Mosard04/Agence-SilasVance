const SOCIAL_PROOF_MESSAGES = {
  fr: {
    zero: "Soyez parmi les premières entreprises à nous confier votre projet.",
    some: (n) => `Déjà ${n} demande${n > 1 ? "s" : ""} reçue${n > 1 ? "s" : ""} — rejoignez-les.`,
    many: (n) => `${n}+ entreprises nous ont déjà contactés.`,
  },
  en: {
    zero: "Be among the first businesses to trust us with your project.",
    some: (n) => `Already ${n} request${n > 1 ? "s" : ""} received — join them.`,
    many: (n) => `${n}+ businesses have already reached out.`,
  },
  es: {
    zero: "Sé de las primeras empresas en confiarnos tu proyecto.",
    some: (n) => `Ya recibimos ${n} solicitud${n > 1 ? "es" : ""} — únete a ellas.`,
    many: (n) => `${n}+ empresas ya nos han contactado.`,
  },
};

async function updateSocialProof() {
  const targets = document.querySelectorAll(".social-proof-text");
  if (!targets.length) return;
  const lang = localStorage.getItem("site-lang") || "fr";
  const m = SOCIAL_PROOF_MESSAGES[lang] || SOCIAL_PROOF_MESSAGES.fr;
  try {
    const res = await fetch("/api/leads/count");
    const data = await res.json();
    const n = data.count || 0;
    const text = n === 0 ? m.zero : (n < 5 ? m.some(n) : m.many(n));
    targets.forEach((el) => { el.textContent = text; el.style.display = ""; });
  } catch (err) {
    // Social proof is a nice-to-have, not a critical path — hide quietly on failure
    // (e.g. the API isn't reachable) rather than show a broken or stale number.
    targets.forEach((el) => { el.style.display = "none"; });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  updateSocialProof();
  document.querySelectorAll(".lang-switch button").forEach((btn) => {
    btn.addEventListener("click", () => setTimeout(updateSocialProof, 0));
  });
});
