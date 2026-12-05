// Page Développement Code & No-Code — aiguilleur (type de projet -> secteur ->
// zone), configurateur de fonctionnalités, visualiseur de jalons et séparateur
// d'infrastructure. Les prix viennent toujours de l'API (jamais dupliqués en
// dur) — les cases à cocher du configurateur ne créent jamais un 5e prix,
// elles orientent seulement vers l'un des 4 modèles déjà existants.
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

  // Jalons descriptifs par modèle — texte pédagogique uniquement (voir
  // config/pricingModels.js pour les pourcentages réels, jamais dupliqués ici
  // en tant que PRIX, seulement en tant que LIBELLÉS d'étape).
  const JALONS = {
    M12: [{ pct: "50%", label: "À la signature, avant le design" }, { pct: "50%", label: "Avant la mise en ligne finale" }],
    M13: [{ pct: "40%", label: "À la signature" }, { pct: "30%", label: "Validation du design/catalogue" }, { pct: "30%", label: "Avant activation des paiements" }],
    M14: [{ pct: "40%", label: "Au démarrage" }, { pct: "30%", label: "Livraison de la version Bêta" }, { pct: "30%", label: "Transfert du code/accès admin" }],
    M15: [{ pct: "40%", label: "À la signature" }, { pct: "30%", label: "Recette technique (tests)" }, { pct: "30%", label: "Mise en production finale" }],
  };

  function renderJalons(modelKey) {
    const section = document.getElementById("jalons-section");
    const timeline = document.getElementById("jalons-timeline");
    const steps = JALONS[modelKey];
    if (!steps) { section.style.display = "none"; return; }
    section.style.display = "block";
    timeline.innerHTML = steps.map(s => `<div class="jalon"><div class="pct">${s.pct}</div><div class="label">${s.label}</div></div>`).join("");
  }

  function priceLineFor(modelKey, zone) {
    const cur = ZONE_CURRENCY[zone];
    const model = CONFIG.models[modelKey];
    if (modelKey === "M12") return `${CUR_FORMAT[cur](convert(model.setup[ZONE_BASE[zone]], cur))} (+ maintenance optionnelle ${CUR_FORMAT[cur](convert(model.maintenance[ZONE_BASE[zone]], cur))}/mois)`;
    if (modelKey === "M13") return `${CUR_FORMAT[cur](convert(model.setup[ZONE_BASE[zone]], cur))} + maintenance ${CUR_FORMAT[cur](convert(model.maintenance[ZONE_BASE[zone]], cur))}/mois (12 mois obligatoires)`;
    if (modelKey === "M14") return `${CUR_FORMAT[cur](convert(model.rangeUsd[0], cur))} – ${CUR_FORMAT[cur](convert(model.rangeUsd[1], cur))}`;
    if (modelKey === "M15") return `${CUR_FORMAT[cur](convert(model.rangeUsd[0], cur))} – ${CUR_FORMAT[cur](convert(model.rangeUsd[1], cur))}+ (+ SLA ${CUR_FORMAT[cur](convert(model.slaRangeUsd[0], cur))}-${CUR_FORMAT[cur](convert(model.slaRangeUsd[1], cur))}/mois en option)`;
    return "Sur devis";
  }

  // --- 1. Aiguilleur : type de projet -> secteur -> résultat (zone globale) ---
  const PROJECT_TYPES = [
    { label: "Site vitrine, landing page ou système de réservation", model: "M12", tech: "Webflow, WordPress ou Framer" },
    { label: "Boutique en ligne ou portail (catalogue, paiements, membres)", model: "M13", tech: "Shopify, WooCommerce ou Webflow e-commerce" },
    { label: "Application / MVP SaaS (comptes, tableau de bord)", model: "M14", tech: "Bubble, FlutterFlow ou Next.js" },
    { label: "Logiciel métier sur-mesure ou institutionnel", model: "M15", tech: "React, Node.js ou Python, haute sécurité" },
  ];
  const SECTOR_BY_MODEL = {
    M12: ["PME locales", "Restaurants", "Cliniques", "Cabinets", "Événements", "Prestataires de services"],
    M13: ["Boutiques de vente au détail", "Marques cosmétiques/vêtements", "Écoles/centres de formation en ligne", "Agences immobilières"],
    M14: ["Startups", "Entrepreneurs de la diaspora", "Entreprises innovantes"],
    M15: ["ONG internationales", "Institutions financières/microfinance", "Hôpitaux", "Grandes entreprises", "Plateformes gouvernementales"],
  };

  function renderStep1() {
    document.getElementById("diag-dot-1").classList.remove("done");
    document.getElementById("diag-dot-2").classList.remove("done");
    document.getElementById("diag-dot-3").classList.remove("done");
    document.getElementById("jalons-section").style.display = "none";
    diagCard.innerHTML = `
      <h3 style="font-size:14.5px; color:var(--text-muted);">Étape 1 — Type de projet</h3>
      ${PROJECT_TYPES.map((o, i) => `<button type="button" class="diag-option" data-step1="${i}">${o.label}</button>`).join("")}
    `;
    diagCard.querySelectorAll("[data-step1]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("diag-dot-1").classList.add("done");
        renderStep2(PROJECT_TYPES[Number(btn.dataset.step1)]);
      });
    });
  }

  function renderStep2(choice) {
    diagCard.innerHTML = `
      <h3 style="font-size:14.5px; color:var(--text-muted);">Étape 2 — Votre secteur</h3>
      ${SECTOR_BY_MODEL[choice.model].map((s, i) => `<button type="button" class="diag-option" data-step2="${i}">${s}</button>`).join("")}
    `;
    diagCard.querySelectorAll("[data-step2]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("diag-dot-2").classList.add("done");
        document.getElementById("diag-dot-3").classList.add("done"); // étape 3 = zone déjà choisie globalement
        renderResult(choice, SECTOR_BY_MODEL[choice.model][Number(btn.dataset.step2)]);
      });
    });
  }

  function renderResult(choice, sector) {
    const zone = currentZone();
    const model = CONFIG.models[choice.model];
    diagCard.innerHTML = `
      <div class="diag-result">
        <p class="eyebrow">Modèle recommandé</p>
        <div class="model-name">${choice.model} — ${model.name}</div>
        <p style="color:var(--text-muted); font-size:13px; margin-top:6px;">Techno conseillée : ${choice.tech}</p>
        <div class="price">${priceLineFor(choice.model, zone)}</div>
        <a href="devis.html?model=${choice.model}&zone=${zone}&note=${encodeURIComponent(`Projet : ${choice.label}. Secteur : ${sector}.`)}" class="btn-lg" style="margin-top:20px; display:inline-block; background:var(--gold); color:#241a05;">Obtenir mon devis technique →</a>
        <button type="button" class="dl-btn" style="margin-top:10px; display:block; margin-left:auto; margin-right:auto;" id="diag-restart">Recommencer</button>
      </div>
    `;
    document.getElementById("diag-restart").addEventListener("click", renderStep1);
    renderJalons(choice.model);
  }

  renderStep1();

  // --- 2. Configurateur de fonctionnalités (oriente vers 1 des 4 modèles,
  // n'invente jamais un 5e prix) ---
  const FEATURES = [
    { key: "paiement", label: "Paiement en ligne (MonCash/Stripe)" },
    { key: "membre", label: "Espace membre" },
    { key: "mobile", label: "Application mobile iOS/Android" },
    { key: "api", label: "Intégration API bancaire" },
    { key: "dashboard", label: "Tableau de bord" },
  ];
  const featureChecksEl = document.getElementById("feature-checks");
  if (featureChecksEl) {
    featureChecksEl.innerHTML = FEATURES.map(f => `
      <label class="feature-check"><input type="checkbox" data-feature="${f.key}"> ${f.label}</label>
    `).join("");

    function renderFeatureResult() {
      const checked = new Set([...featureChecksEl.querySelectorAll("input:checked")].map(el => el.dataset.feature));
      const resultEl = document.getElementById("feature-result");
      if (checked.size === 0) { resultEl.style.display = "none"; return; }

      let modelKey;
      if (checked.has("api")) modelKey = "M15";
      else if (checked.has("mobile")) modelKey = "M14";
      else if (checked.has("paiement") || checked.has("membre") || checked.has("dashboard")) modelKey = "M13";
      else modelKey = "M12";

      const zone = currentZone();
      const model = CONFIG.models[modelKey];
      resultEl.style.display = "block";
      resultEl.innerHTML = `
        <div class="diag-result">
          <p class="eyebrow">Complexité recommandée</p>
          <div class="model-name">${modelKey} — ${model.name}</div>
          <div class="price">${priceLineFor(modelKey, zone)}</div>
        </div>
      `;
      renderJalons(modelKey);
    }
    featureChecksEl.addEventListener("change", renderFeatureResult);
  }

  // --- 3. Séparateur d'infrastructure ---
  const infraSlider = document.getElementById("infra-slider");
  if (infraSlider) {
    function renderInfraSim() {
      const zone = currentZone();
      const cur = ZONE_CURRENCY[zone];
      const infraUsd = Number(infraSlider.value);
      const m12 = CONFIG.models.M12;
      document.getElementById("sim-infra").textContent = CUR_FORMAT[cur](convert(infraUsd, cur)) + " (payé par vous)";
      document.getElementById("sim-maintenance").textContent = CUR_FORMAT[cur](convert(m12.maintenance[ZONE_BASE[zone]], cur)) + "/mois";
    }
    infraSlider.addEventListener("input", renderInfraSim);
    renderInfraSim();
    const zoneEl = document.getElementById("global-zone-select");
    if (zoneEl) new MutationObserver(renderInfraSim).observe(zoneEl, { childList: true, subtree: true });
  }
});
