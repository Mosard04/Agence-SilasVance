// Page Marketing & Recrutement — moteur de diagnostic (3 entrées : objectif,
// secteur, zone) qui recommande UN des 7 modèles M1-M7, plus le simulateur de
// budget pub. Les prix viennent toujours de l'API (jamais dupliqués en dur) —
// cette page ne fait qu'orienter vers site/devis.html pour le vrai devis,
// recalculé côté serveur comme partout ailleurs sur le site.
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

  // --- Double switch Ventes/Recrutement ---
  const btnVentes = document.getElementById("btn-pole-ventes");
  const btnRecrutement = document.getElementById("btn-pole-recrutement");
  let activePole = "ventes";

  function setPole(pole) {
    activePole = pole;
    document.body.className = pole === "ventes" ? "pole-ventes" : "pole-recrutement";
    btnVentes.classList.toggle("active", pole === "ventes");
    btnRecrutement.classList.toggle("active", pole === "recrutement");
    renderSectorStep();
  }
  btnVentes.addEventListener("click", () => setPole("ventes"));
  btnRecrutement.addEventListener("click", () => setPole("recrutement"));

  // --- Moteur de diagnostic : secteur -> modèle recommandé (voir config/pricingModels.js) ---
  const SECTOR_MAP = {
    ventes: [
      { label: "PME, cliniques, écoles, restaurants (besoin récurrent)", model: "M1" },
      { label: "E-commerce, vente au détail à fort volume publicitaire", model: "M2" },
      { label: "Immobilier, concessionnaires auto, services haut de gamme", model: "M3" },
      { label: "Événementiel, lancement, hôtellerie/restauration (campagne ponctuelle)", model: "M4" },
      { label: "ONG / institution internationale", model: "M4", institutional: true },
    ],
    recrutement: [
      { label: "Hôtellerie, restauration, commerces", model: "M5" },
      { label: "Transport/logistique (CDL), BTP, profils techniques rares", model: "M6" },
      { label: "ONG internationales, santé, finance (cadres)", model: "M7" },
    ],
  };

  function renderSectorStep() {
    document.getElementById("diag-dot-2").classList.remove("done");
    document.getElementById("diag-dot-3").classList.remove("done");
    const options = SECTOR_MAP[activePole];
    diagCard.innerHTML = `
      <h3 style="font-size:14.5px; color:var(--text-muted);">Étape 2 — Votre secteur</h3>
      ${options.map((o, i) => `<button type="button" class="diag-option" data-sector-index="${i}">${o.label}</button>`).join("")}
    `;
    diagCard.querySelectorAll("[data-sector-index]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("diag-dot-2").classList.add("done");
        renderResult(options[Number(btn.dataset.sectorIndex)]);
      });
    });
  }

  function renderResult(choice) {
    document.getElementById("diag-dot-3").classList.add("done");
    const zone = currentZone();
    const cur = ZONE_CURRENCY[zone];
    const model = CONFIG.models[choice.model];

    let priceLine = "Sur devis";
    if (model.pricingType === "tiered") {
      const amounts = model.tiers.filter(t => !t.rangeUsd).map(t => convert(t[ZONE_BASE[zone]], cur));
      priceLine = `À partir de ${CUR_FORMAT[cur](Math.min(...amounts))}/mois`;
    } else if (model.pricingType === "fixed") {
      priceLine = CUR_FORMAT[cur](convert(model[ZONE_BASE[zone]], cur));
    } else if (model.pricingType === "fixedPlusPercent") {
      priceLine = `${CUR_FORMAT[cur](convert(model.fixed[ZONE_BASE[zone]], cur))} + ${model.percentRange[0]}-${model.percentRange[1]}%`;
    } else if (model.pricingType === "performance") {
      const setupAmt = model.setupUsd != null ? convert(model.setupUsd, cur) : convert(model.setupRangeUsd[0], cur);
      priceLine = `Setup à partir de ${CUR_FORMAT[cur](setupAmt)}`;
    } else if (model.pricingType === "oneShotOrInstitutional") {
      priceLine = choice.institutional
        ? `${CUR_FORMAT[cur](convert((zone === "haiti" ? model.institutional.rangeLocalUsd : model.institutional.rangeIntlUsd)[0], cur))} – ${CUR_FORMAT[cur](convert((zone === "haiti" ? model.institutional.rangeLocalUsd : model.institutional.rangeIntlUsd)[1], cur))}`
        : `Ex. ${CUR_FORMAT[cur](convert(model.base.exampleUsd, cur))}`;
    } else if (model.pricingType === "commissionOnSalary") {
      priceLine = `${model.commissionPercentRange[0]}-${model.commissionPercentRange[1]}% du salaire annuel`;
    }

    diagCard.innerHTML = `
      <div class="diag-result">
        <p class="eyebrow">Modèle recommandé</p>
        <div class="model-name">${choice.model} — ${model.name}</div>
        <div class="price">${priceLine}</div>
        <p style="color:var(--text-muted); font-size:13px; margin-top:10px;">${model.paymentTerms || ""}</p>
        <a href="devis.html?model=${choice.model}&zone=${zone}" class="btn-lg" style="margin-top:20px; display:inline-block; background:var(--gold); color:#241a05;">Obtenir mon devis exact →</a>
        <button type="button" class="dl-btn" style="margin-top:10px; display:block; margin-left:auto; margin-right:auto;" id="diag-restart">Recommencer</button>
      </div>
    `;
    document.getElementById("diag-restart").addEventListener("click", renderSectorStep);
  }

  renderSectorStep();

  // --- Simulateur de budget pub (modèle M2) ---
  const slider = document.getElementById("budget-slider");
  if (slider) {
    const m2 = CONFIG.models.M2;
    const pctMid = (m2.percentRange[0] + m2.percentRange[1]) / 2 / 100;
    function renderSim() {
      const zone = currentZone();
      const cur = ZONE_CURRENCY[zone];
      const budgetUsd = Number(slider.value);
      const fixedUsd = m2.fixed[ZONE_BASE[zone]];
      const feesUsd = fixedUsd + budgetUsd * pctMid;
      document.getElementById("sim-fees").textContent = CUR_FORMAT[cur](convert(feesUsd, cur));
      document.getElementById("sim-platform").textContent = CUR_FORMAT[cur](convert(budgetUsd, cur)) + " (versé par vous, directement)";
    }
    slider.addEventListener("input", renderSim);
    renderSim();
    // Le budget simulé est en USD (budget pub toujours payé en USD aux plateformes,
    // quelle que soit la zone du client) — seule la conversion d'affichage change.
    const zoneObserver = new MutationObserver(renderSim);
    zoneObserver.observe(document.getElementById("global-zone-select"), { childList: true, subtree: true });
  }
});
