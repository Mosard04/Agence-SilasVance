// Configurateur de devis — 15 modèles exclusifs, 3 onglets, sélecteur de zone
// Haïti/Amérique du Nord & Diaspora/Europe. La grille de prix vient toujours en
// direct de l'API (server/config/pricingModels.js, jamais dupliquée en dur ici)
// et l'estimation finale est toujours recalculée côté serveur à l'envoi — ce
// script ne fait qu'un aperçu client pour le confort visuel.
document.addEventListener("DOMContentLoaded", async () => {
  const ongletTabsEl = document.getElementById("q-onglet-tabs");
  if (!ongletTabsEl) return;

  const ZONE_LABELS = { haiti: "🇭🇹 Haïti (HTG)", na_diaspora: "🌎 Amérique du Nord & Diaspora (USD)", europe: "🇪🇺 Europe (EUR)" };
  const ZONE_CURRENCY = { haiti: "htg", na_diaspora: "usd", europe: "eur" };
  const ZONE_BASE = { haiti: "priceHaitiUsd", na_diaspora: "priceIntlUsd", europe: "priceIntlUsd" };
  const CUR_FORMAT = { usd: n => `$${n.toLocaleString("en-US")}`, eur: n => `${n.toLocaleString("en-US")} €`, htg: n => `${n.toLocaleString("en-US")} HTG` };

  let CONFIG = null;
  try {
    const res = await fetch("/api/quotes/config");
    CONFIG = await res.json();
  } catch {
    document.getElementById("q-models").innerHTML = `<p style="color:var(--text-muted);">Impossible de charger le configurateur — réessaie dans un instant.</p>`;
    return;
  }

  const state = {
    zone: localStorage.getItem("zile-zone") || "haiti",
    onglet: "1",
    modelKey: null,
    tierKey: null,
  };

  function convert(amountUsd, cur) {
    if (amountUsd == null) return null;
    if (cur === "htg") return Math.round(amountUsd * CONFIG.rates.htgPerUsd);
    if (cur === "eur") return Math.round(amountUsd * CONFIG.rates.eurPerUsd);
    return amountUsd;
  }
  function zonedAmount(entry, zone) {
    const usd = entry[ZONE_BASE[zone]];
    return convert(usd, ZONE_CURRENCY[zone]);
  }
  function fmt(n, cur) { return n == null ? "—" : CUR_FORMAT[cur](n); }
  function fmtRange(range, cur) { return !range ? "—" : `${fmt(range[0], cur)} – ${fmt(range[1], cur)}${range.openEnded ? "+" : ""}`; }

  // Aperçu client (texte court par type de modèle) — l'estimation détaillée et
  // définitive est toujours celle renvoyée par POST /api/quotes.
  function previewPrice(model, zone) {
    const cur = ZONE_CURRENCY[zone];
    switch (model.pricingType) {
      case "tiered": {
        const amounts = model.tiers.filter(t => !t.rangeUsd).map(t => zonedAmount(t, zone));
        return amounts.length ? `À partir de ${fmt(Math.min(...amounts), cur)}/mois` : "Sur devis";
      }
      case "fixed": return fmt(zonedAmount(model, zone), cur);
      case "fixedPlusPercent": return `${fmt(zonedAmount(model.fixed, zone), cur)} + ${model.percentRange[0]}-${model.percentRange[1]}%`;
      case "performance": return model.setupUsd != null ? `Setup ${fmt(convert(model.setupUsd, cur), cur)}` : `Setup ${fmtRange(bounds(model.setupRangeUsd.map(v => convert(v, cur))), cur)}`;
      case "oneShotOrInstitutional": return `Ex. ${fmt(convert(model.base.exampleUsd, cur), cur)} (${model.base.split})`;
      case "commissionOnSalary": return `${model.commissionPercentRange[0]}-${model.commissionPercentRange[1]}% du salaire annuel`;
      case "setupPlusMaintenance": {
        const setup = model.setup.priceUsd != null ? convert(model.setup.priceUsd, cur) : zonedAmount(model.setup, zone);
        return `Setup ${fmt(setup, cur)}`;
      }
      case "setupPlusCommission": return `Setup ${fmt(convert(model.setupUsd, cur), cur)} + commission`;
      case "range": case "rangePlusSla": return fmtRange(bounds(model.rangeUsd.map(v => convert(v, cur)), model.openEnded), cur);
      default: return "Sur devis";
    }
  }
  function bounds(arr, openEnded) { return arr ? Object.assign([...arr], { openEnded: !!openEnded }) : null; }

  function renderZones() {
    document.getElementById("q-zones").innerHTML = Object.entries(ZONE_LABELS).map(([key, label]) => `
      <button type="button" class="zone-btn${state.zone === key ? " active" : ""}" data-zone="${key}">${label}</button>
    `).join("");
    document.querySelectorAll("[data-zone]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.zone = btn.dataset.zone;
        localStorage.setItem("zile-zone", state.zone);
        renderZones(); renderModels(); renderTiers(); renderEstimate();
      });
    });
  }

  function renderTabs() {
    ongletTabsEl.innerHTML = Object.entries(CONFIG.onglets).map(([key, o]) => `
      <button type="button" class="onglet-tab${state.onglet === key ? " active" : ""}" data-onglet="${key}">${o.label}</button>
    `).join("");
    document.querySelectorAll("[data-onglet]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.onglet = btn.dataset.onglet;
        state.modelKey = null; state.tierKey = null;
        renderTabs(); renderModels(); renderTiers(); renderEstimate();
        document.getElementById("q-form-wrap").style.display = "none";
      });
    });
  }

  function renderModels() {
    const models = Object.values(CONFIG.models).filter(m => String(m.onglet) === state.onglet);
    document.getElementById("q-models").innerHTML = models.map(m => `
      <button type="button" class="model-card${state.modelKey === m.key ? " active" : ""}" data-model="${m.key}">
        <div class="mkey">${m.key} — ${m.pole}</div>
        <div class="name">${m.name}</div>
        <div class="sectors">${m.sectors}</div>
        <div class="price">${previewPrice(m, state.zone)}</div>
      </button>
    `).join("");
    document.querySelectorAll("[data-model]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.modelKey = btn.dataset.model;
        state.tierKey = null;
        renderModels(); renderTiers(); renderEstimate();
        document.getElementById("q-form-wrap").style.display = CONFIG.models[state.modelKey].pricingType === "tiered" ? "none" : "block";
      });
    });
  }

  function renderTiers() {
    const wrap = document.getElementById("q-tiers-wrap");
    const model = state.modelKey ? CONFIG.models[state.modelKey] : null;
    if (!model || model.pricingType !== "tiered") { wrap.style.display = "none"; return; }
    wrap.style.display = "block";
    const cur = ZONE_CURRENCY[state.zone];
    document.getElementById("q-tiers").innerHTML = model.tiers.map(t => {
      const priceLabel = t.rangeUsd ? fmtRange(bounds(t.rangeUsd.map(v => convert(v, cur)), t.openEnded), cur) : fmt(zonedAmount(t, state.zone), cur);
      return `<button type="button" class="model-card${state.tierKey === t.key ? " active" : ""}" data-tier="${t.key}">
        <div class="name">${t.label}</div><div class="price">${priceLabel}</div>
      </button>`;
    }).join("");
    document.querySelectorAll("[data-tier]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.tierKey = btn.dataset.tier;
        renderTiers(); renderEstimate();
        document.getElementById("q-form-wrap").style.display = "block";
      });
    });
  }

  async function renderEstimate() {
    const rangeEl = document.getElementById("q-estimate-range");
    const periodEl = document.getElementById("q-estimate-period");
    const placeholderEl = document.getElementById("q-estimate-placeholder");
    const model = state.modelKey ? CONFIG.models[state.modelKey] : null;
    if (!model || (model.pricingType === "tiered" && !state.tierKey)) {
      rangeEl.textContent = "—"; periodEl.textContent = ""; placeholderEl.style.display = "block";
      return;
    }
    placeholderEl.style.display = "none";
    rangeEl.textContent = previewPrice(model, state.zone);
    periodEl.textContent = model.billingPeriod === "monthly" ? "/ mois" : model.billingPeriod === "mixed" ? "setup + récurrent" : "ponctuel";
  }

  renderZones();
  renderTabs();
  renderModels();
  renderTiers();
  renderEstimate();

  // Compatibilité avec les anciens liens pricing.html?dept=dev
  const params = new URLSearchParams(location.search);
  const dept = params.get("dept");
  const DEPT_TO_ONGLET = { marketing: "1", automation: "2", dev: "3" };
  if (dept && DEPT_TO_ONGLET[dept]) {
    state.onglet = DEPT_TO_ONGLET[dept];
    renderTabs(); renderModels();
  }

  // Pré-devis depuis site/marketing.html (moteur de diagnostic) : ?model=M3&zone=haiti
  // pré-sélectionne directement le modèle recommandé, sans deviner un palier à sa place
  // pour les modèles à paliers (M1) — l'utilisateur choisit toujours lui-même son palier.
  const presetModel = params.get("model");
  const presetZone = params.get("zone");
  if (presetZone && ZONE_CURRENCY[presetZone]) {
    state.zone = presetZone;
    localStorage.setItem("zile-zone", presetZone);
  }
  if (presetModel && CONFIG.models[presetModel]) {
    state.onglet = String(CONFIG.models[presetModel].onglet);
    state.modelKey = presetModel;
    renderZones(); renderTabs(); renderModels(); renderTiers(); renderEstimate();
    document.getElementById("q-form-wrap").style.display = CONFIG.models[presetModel].pricingType === "tiered" ? "none" : "block";
  }

  // Pré-remplit le message avec le contexte du diagnostic (secteur, estimation ROI...)
  // — le prospect peut toujours le modifier, jamais un champ caché invisible.
  const presetNote = params.get("note");
  if (presetNote) {
    const messageEl = document.getElementById("q-message");
    if (messageEl) messageEl.value = decodeURIComponent(presetNote);
  }

  document.querySelectorAll(".lang-switch button").forEach(btn => {
    btn.addEventListener("click", () => { renderModels(); renderTiers(); });
  });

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
      modelKey: state.modelKey,
      zone: state.zone,
      tierKey: state.tierKey || "",
    };

    try {
      const res = await fetch("/api/quotes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error.textContent = data.error === "invalid_email" ? "Adresse e-mail invalide."
          : data.error === "missing_fields" ? "Merci de remplir tous les champs requis."
          : "Une erreur est survenue — réessaie.";
        error.style.display = "block";
        return;
      }
      form.reset();
      success.style.display = "block";
      if (typeof window.abConvert === "function") window.abConvert();
    } catch {
      error.textContent = "Une erreur est survenue — réessaie.";
      error.style.display = "block";
    } finally {
      btn.disabled = false;
    }
  });
});
