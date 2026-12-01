document.addEventListener("DOMContentLoaded", async () => {
  const band = document.getElementById("counter-band");
  if (!band) return;

  // Compteurs manuels (Airtable ou saisie admin — voir server/routes/stats.js)
  // et compteurs réels (calculés directement depuis l'activité en base, jamais
  // saisis à la main) affichés ensemble, mais seulement ceux qui ne sont pas à
  // zéro — un "0" affiché publiquement se lit comme "aucune activité", pas comme
  // une preuve de rigueur honnête.
  const LABELS = {
    hoursDestroyed: { label: "heures de tâches répétitives éliminées ce mois-ci", format: "number" },
    revenueGenerated: { label: "$ de CA généré par nos agents IA ce mois-ci", format: "dollar" },
    errorsAvoided: { label: "erreurs humaines évitées grâce au CRM", format: "number" },
    realDiagnostics: { label: "diagnostics qualifiés par nos agents IA (site + WhatsApp)", format: "number" },
    caseStudiesPublished: { label: "étude(s) de cas publiée(s)", format: "number" },
  };

  function animateNumber(el, target, prefix = "") {
    const duration = 900;
    const start = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - start) / duration);
      const value = Math.round(target * (1 - Math.pow(1 - progress, 3))); // ease-out
      el.textContent = prefix + value.toLocaleString("en-US");
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  try {
    const res = await fetch("/api/stats/counters");
    const data = await res.json();

    const items = Object.entries(LABELS)
      .map(([key, meta]) => ({ key, value: Number(data[key]) || 0, ...meta }))
      .filter(item => item.value > 0);

    if (items.length === 0) {
      band.innerHTML = `<div class="wrap counter-inner"><span class="counter-zero">🪃 Les premiers résultats de nos clients apparaîtront ici — les compteurs démarrent à zéro, honnêtement.</span></div>`;
      return;
    }

    band.innerHTML = `
      <div class="wrap counter-inner">
        ${items.map(item => `<div class="counter-item"><span class="counter-num" id="c-${item.key}">0</span><span class="counter-label">${item.label}</span></div>`).join("")}
      </div>`;

    items.forEach(item => {
      const el = document.getElementById(`c-${item.key}`);
      animateNumber(el, item.value, item.format === "dollar" ? "$" : "");
    });
  } catch (err) {
    band.style.display = "none";
  }
});
