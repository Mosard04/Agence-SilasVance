// Page Automatisations IA & CRM — calculateur de ROI, diagnostic (secteur ->
// outils -> objectif) recommandant l'un des 4 modèles M8-M11, et séparateur de
// coûts agence/outils tiers. Les prix viennent toujours de l'API (jamais
// dupliqués en dur) — le "Bac à Sable IA" plus bas sur la page est le VRAI
// Neuro-Closer (voir assets/neuro-closer.js), pas une démo scénarisée.
document.addEventListener("DOMContentLoaded", async () => {
  const diagCard = document.getElementById("diag-card");
  if (!diagCard) return;

  const ZONE_CURRENCY = { haiti: "htg", na_diaspora: "usd", europe: "eur" };
  const ZONE_BASE = { haiti: "priceHaitiUsd", na_diaspora: "priceIntlUsd", europe: "priceIntlUsd" };
  const CUR_FORMAT = { usd: n => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`, eur: n => `${n.toLocaleString("en-US", { maximumFractionDigits: 0 })} €`, htg: n => `${n.toLocaleString("en-US", { maximumFractionDigits: 0 })} HTG` };

  let CONFIG = null;
  try {
    const res = await fetch("/api/quotes/config");
    CONFIG = await res.json();
  } catch {
    diagCard.innerHTML = `<p style="color:var(--text-muted); text-align:center;">Impossible de charger le diagnostic — réessaie dans un instant.</p>`;
    return;
  }

  function currentZone() { return localStorage.getItem("zile-zone") || "haiti"; }
  function convert(amountUsd, cur) {
    if (amountUsd == null) return null;
    if (cur === "htg") return amountUsd * CONFIG.rates.htgPerUsd;
    if (cur === "eur") return amountUsd * CONFIG.rates.eurPerUsd;
    return amountUsd;
  }

  // --- 1. Calculateur de ROI ---
  // Hypothèses explicites et illustratives (jamais présentées comme une donnée
  // mesurée) : ~5 minutes de traitement manuel par message, ~20% des messages
  // sans réponse à temps se traduisent en vente perdue. Affiché avec un
  // disclaimer dans la page — jamais un chiffre garanti.
  const roiMessages = document.getElementById("roi-messages");
  const roiPanier = document.getElementById("roi-panier");
  function renderRoi() {
    const messages = Math.max(0, Number(roiMessages.value) || 0);
    const panier = Math.max(0, Number(roiPanier.value) || 0);
    const hoursPerMonth = Math.round(messages * 4.33 * (5 / 60));
    const revenuePerMonth = Math.round(messages * 4.33 * panier * 0.20);
    document.getElementById("roi-hours").textContent = `≈ ${hoursPerMonth} heures perdues/mois`;
    document.getElementById("roi-revenue").textContent = `≈ $${revenuePerMonth.toLocaleString("en-US")} de ventes manquées/mois`;
  }
  if (roiMessages && roiPanier) {
    roiMessages.addEventListener("input", renderRoi);
    roiPanier.addEventListener("input", renderRoi);
    renderRoi();
  }

  // --- 2. Diagnostic d'architecture : secteur -> outils -> objectif ---
  const SECTOR_OPTIONS = [
    { label: "PME locales, cliniques, cabinets juridiques, écoles, agences immobilières", model: "M8" },
    { label: "Commerces de détail, salons de beauté, restaurants, petits prestataires", model: "M9" },
    { label: "E-commerce, concessionnaires auto, cliniques esthétiques (base de clients inactifs)", model: "M10" },
    { label: "ONG internationales, institutions financières, grandes entreprises, hôpitaux", model: "M11" },
  ];
  const TOOLS_OPTIONS = [
    { label: "Aucun outil, je veux du clé en main", biasModel: "M9" },
    { label: "J'ai déjà WhatsApp/Instagram Business à connecter", biasModel: "M8" },
    { label: "Systèmes complexes à intégrer (ERP, multi-outils)", biasModel: "M11" },
  ];
  const GOAL_OPTIONS = [
    { label: "Gain de temps (automatiser réponses/RDV)", overrideModel: null },
    { label: "Relance de ventes (paniers abandonnés, devis non signés)", overrideModel: "M10" },
  ];

  const diagState = { sectorModel: null, toolsBias: null };

  function renderStep1() {
    document.getElementById("diag-dot-1").classList.remove("done");
    document.getElementById("diag-dot-2").classList.remove("done");
    document.getElementById("diag-dot-3").classList.remove("done");
    diagCard.innerHTML = `
      <h3 style="font-size:14.5px; color:var(--text-muted);">Étape 1 — Votre secteur</h3>
      ${SECTOR_OPTIONS.map((o, i) => `<button type="button" class="diag-option" data-step1="${i}">${o.label}</button>`).join("")}
    `;
    diagCard.querySelectorAll("[data-step1]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("diag-dot-1").classList.add("done");
        diagState.sectorModel = SECTOR_OPTIONS[Number(btn.dataset.step1)].model;
        renderStep2();
      });
    });
  }

  function renderStep2() {
    diagCard.innerHTML = `
      <h3 style="font-size:14.5px; color:var(--text-muted);">Étape 2 — Vos outils actuels</h3>
      ${TOOLS_OPTIONS.map((o, i) => `<button type="button" class="diag-option" data-step2="${i}">${o.label}</button>`).join("")}
    `;
    diagCard.querySelectorAll("[data-step2]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("diag-dot-2").classList.add("done");
        // Ne raffine que si le secteur hésitait entre M8/M9 (les deux seuls
        // modèles dont les secteurs peuvent se chevaucher dans la vraie vie) —
        // M10/M11 restent déterminés par leur secteur, déjà distinctif.
        if (["M8", "M9"].includes(diagState.sectorModel)) {
          diagState.sectorModel = TOOLS_OPTIONS[Number(btn.dataset.step2)].biasModel === "M11" ? "M11" : TOOLS_OPTIONS[Number(btn.dataset.step2)].biasModel;
        }
        renderStep3();
      });
    });
  }

  function renderStep3() {
    diagCard.innerHTML = `
      <h3 style="font-size:14.5px; color:var(--text-muted);">Étape 3 — Votre objectif principal</h3>
      ${GOAL_OPTIONS.map((o, i) => `<button type="button" class="diag-option" data-step3="${i}">${o.label}</button>`).join("")}
    `;
    diagCard.querySelectorAll("[data-step3]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("diag-dot-3").classList.add("done");
        const override = GOAL_OPTIONS[Number(btn.dataset.step3)].overrideModel;
        renderResult(override || diagState.sectorModel);
      });
    });
  }

  function renderResult(modelKey) {
    const zone = currentZone();
    const cur = ZONE_CURRENCY[zone];
    const model = CONFIG.models[modelKey];

    let priceLine = "Sur devis";
    if (modelKey === "M8") {
      priceLine = `Setup ${CUR_FORMAT[cur](convert(model.setup[ZONE_BASE[zone]], cur))} + maintenance ${CUR_FORMAT[cur](convert(model.maintenance[ZONE_BASE[zone]], cur))}/mois`;
    } else if (modelKey === "M9") {
      priceLine = `Démarrage ${CUR_FORMAT[cur](convert(model.setup.priceUsd, cur))} + ${CUR_FORMAT[cur](convert(model.maintenance[ZONE_BASE[zone]], cur))}/mois`;
    } else if (modelKey === "M10") {
      priceLine = `Setup ${CUR_FORMAT[cur](convert(model.setupUsd, cur))} + ${model.commissionPercentRange[0]}-${model.commissionPercentRange[1]}% du CA généré`;
    } else if (modelKey === "M11") {
      priceLine = `${CUR_FORMAT[cur](convert(model.rangeUsd[0], cur))} – ${CUR_FORMAT[cur](convert(model.rangeUsd[1], cur))}+`;
    }

    diagCard.innerHTML = `
      <div class="diag-result">
        <p class="eyebrow">Modèle recommandé</p>
        <div class="model-name">${modelKey} — ${model.name}</div>
        <div class="price">${priceLine}</div>
        <a href="devis.html?model=${modelKey}&zone=${zone}&note=${encodeURIComponent("Secteur/besoin identifié via le diagnostic Automatisation IA & CRM.")}" class="btn-lg" style="margin-top:20px; display:inline-block; background:var(--gold); color:#241a05;">Obtenir mon devis exact →</a>
        <button type="button" class="dl-btn" style="margin-top:10px; display:block; margin-left:auto; margin-right:auto;" id="diag-restart">Recommencer</button>
      </div>
    `;
    document.getElementById("diag-restart").addEventListener("click", renderStep1);
  }

  renderStep1();

  // --- 3. Séparateur de coûts agence vs outils tiers ---
  const costSlider = document.getElementById("cost-slider");
  if (costSlider) {
    function renderCostSim() {
      const zone = currentZone();
      const cur = ZONE_CURRENCY[zone];
      const toolsUsd = Number(costSlider.value);
      const m8 = CONFIG.models.M8;
      document.getElementById("sim-tools").textContent = CUR_FORMAT[cur](convert(toolsUsd, cur)) + " (payé par vous)";
      document.getElementById("sim-maintenance").textContent = CUR_FORMAT[cur](convert(m8.maintenance[ZONE_BASE[zone]], cur)) + "/mois";
    }
    costSlider.addEventListener("input", renderCostSim);
    renderCostSim();
    const zoneObserver = new MutationObserver(renderCostSim);
    const zoneEl = document.getElementById("global-zone-select");
    if (zoneEl) zoneObserver.observe(zoneEl, { childList: true, subtree: true });
  }
});
