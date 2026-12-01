// Configurateur de devis — récupère la grille de prix en direct depuis
// l'API (jamais dupliquée en dur ici, voir server/lib/quoteConfigurator.js),
// calcule une estimation en direct pour le confort visuel, mais la valeur
// réellement enregistrée est toujours recalculée côté serveur à l'envoi.
document.addEventListener("DOMContentLoaded", async () => {
  const deptEl = document.getElementById("q-departments");
  if (!deptEl) return;

  const lang = () => localStorage.getItem("site-lang") || "fr";

  let CONFIG = null;
  try {
    const res = await fetch("/api/quotes/config");
    CONFIG = await res.json();
  } catch {
    deptEl.innerHTML = `<p style="color:var(--text-muted);">Impossible de charger le configurateur — réessaie dans un instant.</p>`;
    return;
  }

  const state = { department: null, tier: null, addons: new Set() };

  function renderDepartments() {
    deptEl.innerHTML = Object.entries(CONFIG).map(([key, dept]) => `
      <button type="button" class="dept-card${state.department === key ? " active" : ""}" data-dept="${key}">
        <div class="name">${dept.label[lang()] || dept.label.fr}</div>
      </button>
    `).join("");
    deptEl.querySelectorAll("[data-dept]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.department = btn.dataset.dept;
        state.tier = null;
        state.addons.clear();
        renderDepartments();
        renderTiers();
        renderAddons();
        renderEstimate();
        document.getElementById("q-tiers-wrap").style.display = "block";
      });
    });
  }

  function renderTiers() {
    const wrap = document.getElementById("q-tiers");
    const wrapOuter = document.getElementById("q-tiers-wrap");
    if (!state.department) { wrapOuter.style.display = "none"; return; }
    const dept = CONFIG[state.department];
    wrap.innerHTML = Object.entries(dept.tiers).map(([key, tier]) => {
      const priceLabel = tier.priceUsd != null ? `$${tier.priceUsd}` : `$${tier.priceMinUsd}–$${tier.priceMaxUsd}`;
      return `
        <button type="button" class="dept-card${state.tier === key ? " active" : ""}" data-tier="${key}">
          <div class="name">${tier.label[lang()] || tier.label.fr}</div>
          <div style="color:var(--text-muted); font-size:13px; margin-top:4px;">${priceLabel}</div>
        </button>
      `;
    }).join("");
    wrap.querySelectorAll("[data-tier]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.tier = btn.dataset.tier;
        renderTiers();
        renderEstimate();
        document.getElementById("q-addons-wrap").style.display = "block";
        document.getElementById("q-form-wrap").style.display = "block";
      });
    });
  }

  function renderAddons() {
    const wrap = document.getElementById("q-addons");
    if (!state.department) return;
    const dept = CONFIG[state.department];
    wrap.innerHTML = Object.entries(dept.addons).map(([key, addon]) => `
      <label class="addon-row">
        <span><input type="checkbox" data-addon="${key}"> ${addon.label[lang()] || addon.label.fr}</span>
        <span style="color:var(--text-muted); font-size:13px;">+$${addon.priceUsd}</span>
      </label>
    `).join("");
    wrap.querySelectorAll("[data-addon]").forEach(cb => {
      cb.addEventListener("change", () => {
        if (cb.checked) state.addons.add(cb.dataset.addon); else state.addons.delete(cb.dataset.addon);
        renderEstimate();
      });
    });
  }

  function renderEstimate() {
    const rangeEl = document.getElementById("q-estimate-range");
    const periodEl = document.getElementById("q-estimate-period");
    const placeholderEl = document.getElementById("q-estimate-placeholder");
    if (!state.department || !state.tier) {
      rangeEl.textContent = "—"; periodEl.textContent = ""; placeholderEl.style.display = "block";
      return;
    }
    placeholderEl.style.display = "none";
    const dept = CONFIG[state.department];
    const tier = dept.tiers[state.tier];
    const baseMin = tier.priceMinUsd != null ? tier.priceMinUsd : tier.priceUsd;
    const baseMax = tier.priceMaxUsd != null ? tier.priceMaxUsd : tier.priceUsd;
    const addonsSum = [...state.addons].reduce((s, k) => s + (dept.addons[k] ? dept.addons[k].priceUsd : 0), 0);
    const min = baseMin + addonsSum, max = baseMax + addonsSum;
    rangeEl.textContent = min === max ? `$${min}` : `$${min}–$${max}`;
    const t = (key) => (typeof I18N !== 'undefined' && I18N[lang()] && I18N[lang()][key]) || key;
    periodEl.textContent = dept.billingPeriod === "monthly" ? t("quote.estimate.monthly") : t("quote.estimate.once");
  }

  renderDepartments();

  // Les boutons de langue ne touchent que les [data-i18n] (voir i18n.js) — les
  // libellés dynamiques (départements/forfaits/options) doivent être regénérés
  // à la main quand la langue change.
  document.querySelectorAll(".lang-switch button").forEach(btn => {
    btn.addEventListener("click", () => {
      renderDepartments();
      renderTiers();
      renderAddons();
      renderEstimate();
    });
  });

  // Pré-sélection depuis un lien externe (?dept=marketing|automation|dev)
  const params = new URLSearchParams(location.search);
  const presetDept = params.get("dept");
  if (presetDept && CONFIG[presetDept]) {
    document.querySelector(`[data-dept="${presetDept}"]`)?.click();
  }

  const form = document.getElementById("q-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("q-submit");
    const success = document.getElementById("q-success");
    const error = document.getElementById("q-error");
    success.style.display = "none"; error.style.display = "none";
    btn.disabled = true;

    const payload = {
      name: document.getElementById("q-name").value,
      email: document.getElementById("q-email").value,
      company: document.getElementById("q-company").value,
      phone: document.getElementById("q-phone").value,
      message: document.getElementById("q-message").value,
      department: state.department,
      tierKey: state.tier,
      addonKeys: [...state.addons],
    };

    try {
      const res = await fetch("/api/quotes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const t = (key) => (typeof I18N !== 'undefined' && I18N[lang()] && I18N[lang()][key]) || key;
        error.textContent = data.error === "invalid_email" ? t("quote.form.err.email")
          : data.error === "missing_fields" ? t("quote.form.err.fields")
          : t("quote.form.err.generic");
        error.style.display = "block";
        return;
      }
      form.reset();
      success.style.display = "block";
      if (typeof window.abConvert === "function") window.abConvert();
    } catch {
      const t = (key) => (typeof I18N !== 'undefined' && I18N[lang()] && I18N[lang()][key]) || key;
      error.textContent = t("quote.form.err.generic");
      error.style.display = "block";
    } finally {
      btn.disabled = false;
    }
  });
});
