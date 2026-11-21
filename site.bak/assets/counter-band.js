document.addEventListener("DOMContentLoaded", async () => {
  const band = document.getElementById("counter-band");
  if (!band) return;

  const LABELS = {
    hoursDestroyed: "heures de tâches répétitives éliminées ce mois-ci",
    revenueGenerated: "$ de CA généré par nos agents IA ce mois-ci",
    errorsAvoided: "erreurs humaines évitées grâce au CRM",
  };

  function animateNumber(el, target) {
    const duration = 900;
    const start = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - start) / duration);
      const value = Math.round(target * (1 - Math.pow(1 - progress, 3))); // ease-out
      el.textContent = value.toLocaleString("en-US");
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  try {
    const res = await fetch("/api/stats/counters");
    const data = await res.json();
    const allZero = !data.hoursDestroyed && !data.revenueGenerated && !data.errorsAvoided;

    if (allZero) {
      band.innerHTML = `<div class="wrap counter-inner"><span class="counter-zero">🪃 Les premiers résultats de nos clients apparaîtront ici — les compteurs démarrent à zéro, honnêtement.</span></div>`;
      return;
    }

    band.innerHTML = `
      <div class="wrap counter-inner">
        <div class="counter-item"><span class="counter-num" id="c-hours">0</span><span class="counter-label">${LABELS.hoursDestroyed}</span></div>
        <div class="counter-item"><span class="counter-num" id="c-revenue">$0</span><span class="counter-label">${LABELS.revenueGenerated}</span></div>
        <div class="counter-item"><span class="counter-num" id="c-errors">0</span><span class="counter-label">${LABELS.errorsAvoided}</span></div>
      </div>`;

    const hEl = document.getElementById("c-hours");
    const rEl = document.getElementById("c-revenue");
    const eEl = document.getElementById("c-errors");
    animateNumber(hEl, data.hoursDestroyed);
    animateNumber(eEl, data.errorsAvoided);
    // Revenue needs a $ prefix, so animate manually.
    (function animateRevenue() {
      const duration = 900, start = performance.now(), target = data.revenueGenerated;
      function tick(now) {
        const progress = Math.min(1, (now - start) / duration);
        const value = Math.round(target * (1 - Math.pow(1 - progress, 3)));
        rEl.textContent = "$" + value.toLocaleString("en-US");
        if (progress < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    })();
  } catch (err) {
    band.style.display = "none";
  }
});
