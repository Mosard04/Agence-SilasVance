// Sélecteur de zone/devise global, mémorisé sur tout le site (localStorage
// "zile-zone" — même clé que site/assets/devis.js, pour que le choix se
// retrouve déjà fait en arrivant sur le configurateur de devis).
document.addEventListener("DOMContentLoaded", () => {
  const el = document.getElementById("global-zone-select");
  if (!el) return;

  const ZONE_LABELS = { haiti: "🇭🇹 Haïti (HTG)", na_diaspora: "🌎 Amérique du Nord & Diaspora (USD)", europe: "🇪🇺 Europe (EUR)" };
  const zone = localStorage.getItem("zile-zone") || "haiti";

  function render(current) {
    el.innerHTML = Object.entries(ZONE_LABELS).map(([key, label]) => `
      <button type="button" class="zone-btn${current === key ? " active" : ""}" data-zone="${key}">${label}</button>
    `).join("");
    el.querySelectorAll("[data-zone]").forEach(btn => {
      btn.addEventListener("click", () => {
        localStorage.setItem("zile-zone", btn.dataset.zone);
        render(btn.dataset.zone);
      });
    });
  }
  render(zone);
});
