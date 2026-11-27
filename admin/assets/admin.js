const API = "/api";
// Doit être IDENTIQUE à ADMIN_SECRET_PATH dans server/.env (et au ADMIN_PATH de
// site/assets/zile-nav.js) — pas de build step dans ce projet, donc les 3 valeurs
// se mettent à jour à la main ensemble si tu changes le chemin secret.
const ADMIN_PATH = "admin";

async function apiAdminLogin(email, password) {
  return fetch(`${API}/${ADMIN_PATH}-auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
    body: JSON.stringify({ email, password }),
  });
}
async function apiAdminLogout() {
  await fetch(`${API}/${ADMIN_PATH}-auth/logout`, { method: "POST", credentials: "include" });
  window.location.href = "index.html";
}
async function apiAdminMe() {
  const res = await fetch(`${API}/${ADMIN_PATH}-auth/me`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function aGet(path) {
  const res = await fetch(`${API}/${ADMIN_PATH}${path}`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function aPost(path, body) {
  const res = await fetch(`${API}/${ADMIN_PATH}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

function initAdminLogin() {
  (async () => { const me = await apiAdminMe(); if (me) window.location.href = "dashboard.html"; })();

  const form = document.getElementById("login-form");
  const errorEl = document.getElementById("login-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.style.display = "none";
    const email = document.getElementById("login-email").value;
    const pass = document.getElementById("login-password").value;
    const res = await apiAdminLogin(email, pass);
    if (res.ok) { window.location.href = "dashboard.html"; }
    else {
      const data = await res.json().catch(() => ({}));
      errorEl.textContent = data.message || "Identifiants incorrects.";
      errorEl.style.display = "block";
    }
  });
}

const STATUS_LABEL = { pending: "En attente", due: "Dû", paid_out: "Versé" };
const STATUS_CLASS = { pending: "", due: "pending", paid_out: "ok" };

async function initAdminDashboard() {
  const me = await apiAdminMe();
  if (!me) { window.location.href = "index.html"; return; }
  document.getElementById("a-name").textContent = me.name;
  document.getElementById("a-initial").textContent = me.name.charAt(0);
  document.getElementById("logout-btn").addEventListener("click", apiAdminLogout);

  document.querySelectorAll(".nav-item").forEach(item => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach(i => i.classList.remove("active"));
      item.classList.add("active");
      document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
      document.getElementById("view-" + item.dataset.view).classList.add("active");
      loadView(item.dataset.view);
    });
  });

  loadView("overview");
}

// Vues avec rafraîchissement automatique (setInterval) : doit s'arrêter dès qu'on
// quitte la vue, sinon le minuteur continue de tourner et d'appeler l'API en arrière-plan.
let activePolls = [];
function stopAllPolling() { activePolls.forEach(clearInterval); activePolls = []; }

function loadView(view) {
  stopAllPolling();
  if (view === "overview") renderOverview();
  else if (view === "leads") renderLeads();
  else if (view === "audits") renderAudits();
  else if (view === "agencies") renderAgencies();
  else if (view === "clients") renderClients();
  else if (view === "churn-risk") renderChurnRisk();
  else if (view === "partners") renderPartners();
  else if (view === "commissions") renderCommissions();
  else if (view === "invoices") renderInvoicesLedger();
  else if (view === "creators") renderCreatorApplications();
  else if (view === "missions") renderMissions();
  else if (view === "counters") renderCounters();
  else if (view === "videos") renderVideoQueue();
  else if (view === "security") renderSecurity();
  else if (view === "bottlenecks") renderBottlenecks();
  else if (view === "ad-fatigue") renderAdFatigue();
  else if (view === "ai-decisions") renderAiDecisions();
  else if (view === "live-conversations") renderLiveConversations();
  else if (view === "ai-budget") renderAiBudget();
  else if (view === "audit-journal") renderAuditJournal();
  else if (view === "appointments") renderAppointments();
  else if (view === "rag") renderRag();
}

async function renderRag() {
  const el = document.getElementById("view-rag");
  el.innerHTML = `
    <div class="topbar"><h1>Base de connaissances (RAG)</h1></div>
    <div class="card">
      <p style="font-size:13.5px; color:var(--text-muted); margin-bottom:14px;">Les PDF uploadés ici (tarifs, catalogue, procédures) sont découpés et indexés pour que l'Agent Neuro-Closer réponde depuis vos vrais documents plutôt que d'improviser.</p>
      <div id="rag-config-warning" style="display:none; color:var(--danger); font-size:13px; margin-bottom:12px;">⚠️ VOYAGE_API_KEY n'est pas configurée — l'upload et la recherche documentaire sont désactivés (voir server/.env.example).</div>
      <div class="form-grid">
        <div class="field"><label>Titre du document</label><input id="rag-title" type="text" placeholder="ex: Grille tarifaire 2026"></div>
        <div class="field"><label>Fichier PDF</label><input id="rag-file" type="file" accept="application/pdf"></div>
      </div>
      <button class="btn" id="rag-submit" style="width:auto; padding:11px 22px;">Uploader et indexer</button>
      <p class="form-msg" id="rag-msg"></p>
    </div>
    <div class="card" style="margin-top:16px; padding:0; overflow:hidden;">
      <table><thead><tr><th>Titre</th><th>Morceaux indexés</th><th>Ajouté le</th><th></th></tr></thead><tbody id="rag-rows"></tbody></table>
    </div>
    <div class="empty" id="rag-empty" style="display:none;">Aucun document pour l'instant.</div>
    <div id="rag-missed-container"></div>
  `;

  document.getElementById("rag-submit").addEventListener("click", async () => {
    const msg = document.getElementById("rag-msg");
    const fileInput = document.getElementById("rag-file");
    const file = fileInput.files[0];
    if (!file) { msg.className = "form-msg err"; msg.style.display = "block"; msg.textContent = "Choisis un fichier PDF."; return; }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", document.getElementById("rag-title").value);
    msg.className = "form-msg"; msg.style.display = "block"; msg.textContent = "Indexation en cours…";
    try {
      const res = await fetch(`${API}/admin/rag-documents`, { method: "POST", credentials: "include", body: fd });
      const data = await res.json().catch(() => ({}));
      msg.className = "form-msg " + (res.ok ? "ok" : "err");
      msg.textContent = res.ok ? `Indexé : ${data.chunkCount} morceau(x).` : (data.message || "Erreur lors de l'upload.");
      if (res.ok) { document.getElementById("rag-title").value = ""; fileInput.value = ""; renderRag(); }
    } catch (e) {
      msg.className = "form-msg err"; msg.textContent = "Connexion perdue — réessaie.";
    }
  });

  const data = await aGet("/rag-documents");
  if (data) {
    if (!data.configured) document.getElementById("rag-config-warning").style.display = "block";
    if (!data.documents || data.documents.length === 0) {
      document.getElementById("rag-empty").style.display = "block";
    } else {
      document.getElementById("rag-rows").innerHTML = data.documents.map(d => `
        <tr>
          <td>${esc(d.title)}</td>
          <td>${d.chunk_count}</td>
          <td>${new Date(d.created_at).toLocaleDateString("fr-FR")}</td>
          <td><button class="link-btn" data-del="${d.id}" style="color:var(--danger); background:none; border:none; cursor:pointer; font-size:13px;">Supprimer</button></td>
        </tr>
      `).join("");
      document.querySelectorAll("[data-del]").forEach(btn => {
        btn.addEventListener("click", async () => {
          if (!confirm("Supprimer ce document et tous ses morceaux indexés ?")) return;
          await fetch(`${API}/admin/rag-documents/${btn.dataset.del}`, { method: "DELETE", credentials: "include" });
          renderRag();
        });
      });
    }
  }

  await renderRagMissedQueries();
}

const RAG_MISS_REASON_LABEL = { no_documents: "Aucun document indexé", low_confidence: "Aucun extrait assez pertinent" };

async function renderRagMissedQueries() {
  document.getElementById("rag-missed-container").innerHTML = `
    <div class="card" style="margin-top:16px;">
      <div class="topbar" style="margin-bottom:10px;">
        <h3>Requêtes manquées</h3>
        <button class="dl-btn" id="rag-miss-clear">Vider le journal</button>
      </div>
      <p style="font-size:13px; color:var(--text-muted); margin-bottom:14px;">Questions de visiteurs pour lesquelles aucun document indexé n'avait de réponse pertinente — un bon point de départ pour savoir quoi uploader en priorité.</p>
      <div id="rag-miss-rows">Chargement…</div>
    </div>
  `;

  document.getElementById("rag-miss-clear").addEventListener("click", async () => {
    if (!confirm("Vider tout le journal des requêtes manquées ?")) return;
    await fetch(`${API}/admin/rag-missed-queries`, { method: "DELETE", credentials: "include" });
    renderRagMissedQueries();
  });

  const rows = await aGet("/rag-missed-queries");
  const rowsEl = document.getElementById("rag-miss-rows");
  if (!rows || rows.length === 0) { rowsEl.innerHTML = `<p class="empty">Aucune requête manquée pour l'instant.</p>`; return; }
  rowsEl.innerHTML = `
    <table><thead><tr><th>Question</th><th>Raison</th><th>Date</th></tr></thead><tbody>
      ${rows.map(r => `
        <tr>
          <td style="max-width:420px;">${esc(r.query)}</td>
          <td><span class="badge">${RAG_MISS_REASON_LABEL[r.reason] || r.reason}${r.bestScore != null ? ` (${Number(r.bestScore).toFixed(2)})` : ""}</span></td>
          <td>${new Date(r.createdAt).toLocaleDateString("fr-FR")}</td>
        </tr>
      `).join("")}
    </tbody></table>
  `;
}

async function renderAppointments() {
  const el = document.getElementById("view-appointments");
  el.innerHTML = `
    <div class="topbar"><h1>Rendez-vous</h1></div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Ouvrir un nouveau créneau</h3>
      <div class="form-grid">
        <div class="field"><label>Date et heure</label><input id="ap-datetime" type="datetime-local"></div>
        <div class="field"><label>Durée (minutes)</label><input id="ap-duration" type="number" value="15" min="5" max="240"></div>
      </div>
      <button class="btn" id="ap-submit" style="width:auto; padding:11px 22px;">Ouvrir le créneau</button>
      <p class="form-msg" id="ap-msg"></p>
    </div>
    <div class="card" style="margin-top:16px; padding:0; overflow:hidden;">
      <table><thead><tr><th>Date</th><th>Durée</th><th>Statut</th><th>Réservé par</th><th></th></tr></thead><tbody id="ap-rows"></tbody></table>
    </div>
    <div class="empty" id="ap-empty" style="display:none;">Aucun créneau pour l'instant.</div>
  `;

  document.getElementById("ap-submit").addEventListener("click", async () => {
    const msg = document.getElementById("ap-msg");
    const dt = document.getElementById("ap-datetime").value;
    if (!dt) { msg.className = "form-msg err"; msg.style.display = "block"; msg.textContent = "Choisis une date."; return; }
    const { ok, data } = await aPost("/appointment-slots", {
      startsAt: new Date(dt).toISOString(),
      durationMinutes: document.getElementById("ap-duration").value,
    });
    msg.className = "form-msg " + (ok ? "ok" : "err");
    msg.style.display = "block";
    msg.textContent = ok ? "Créneau ouvert." : (data.message || "Erreur.");
    if (ok) renderAppointments();
  });

  const rows = await aGet("/appointment-slots");
  if (!rows || rows.length === 0) { document.getElementById("ap-empty").style.display = "block"; return; }
  document.getElementById("ap-rows").innerHTML = rows.map(s => `
    <tr>
      <td>${new Date(s.starts_at).toLocaleString("fr-FR")}</td>
      <td>${s.duration_minutes} min</td>
      <td><span class="badge ${s.status === 'available' ? 'ok' : s.status === 'booked' ? 'pending' : ''}">${s.status}</span></td>
      <td>${s.lead_name ? esc(s.lead_name) + " (" + esc(s.lead_email) + ")" : "—"}</td>
      <td>${s.status === 'available' ? `<button class="link-btn" data-cancel="${s.id}" style="color:var(--danger); background:none; border:none; cursor:pointer; font-size:13px;">Annuler</button>` : ""}</td>
    </tr>
  `).join("");
  document.querySelectorAll("[data-cancel]").forEach(btn => {
    btn.addEventListener("click", async () => {
      await aPost(`/appointment-slots/${btn.dataset.cancel}/cancel`, {});
      renderAppointments();
    });
  });
}

async function renderAuditJournal() {
  const el = document.getElementById("view-audit-journal");
  el.innerHTML = `
    <div class="topbar"><h1>Journal d'audit</h1></div>
    <div class="card" style="margin-bottom:16px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
      <p style="font-size:13.5px; color:var(--text-muted); margin:0;">Chaque ligne est chaînée par hash à la précédente — toute modification ou suppression après coup (même un accès direct à la base) casse la chaîne de façon détectable.</p>
      <button id="aj-verify-btn" class="tier-cta" style="background:var(--surface-2); border:1px solid var(--line); color:var(--text); cursor:pointer; white-space:nowrap;">Vérifier l'intégrité</button>
    </div>
    <div id="aj-verify-result" style="display:none; margin-bottom:16px;"></div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Date</th><th>Événement</th><th>Acteur</th><th>IP</th><th>Détails</th></tr></thead><tbody id="aj-rows"></tbody></table>
    </div>
    <div class="empty" id="aj-empty" style="display:none;">Aucun événement pour l'instant.</div>
  `;
  document.getElementById("aj-verify-btn").addEventListener("click", async () => {
    const box = document.getElementById("aj-verify-result");
    box.style.display = "block";
    box.innerHTML = `<p style="color:var(--text-muted); font-size:13.5px;">Vérification en cours…</p>`;
    const data = await aGet("/audit-logs/verify");
    if (!data) { box.innerHTML = `<p style="color:var(--danger);">Échec de la vérification.</p>`; return; }
    box.innerHTML = data.ok
      ? `<p style="color:var(--ok); font-size:13.5px;">✓ Chaîne intacte — ${data.totalRows} ligne(s) vérifiée(s), aucune altération détectée.</p>`
      : `<p style="color:var(--danger); font-size:13.5px;">⚠️ Chaîne rompue à la ligne #${data.brokenAt} (${data.reason}) — une altération a eu lieu après l'écriture initiale.</p>`;
  });
  const rows = await aGet("/audit-logs");
  if (!rows || rows.length === 0) { document.getElementById("aj-empty").style.display = "block"; return; }
  document.getElementById("aj-rows").innerHTML = rows.map(r => `
    <tr>
      <td style="white-space:nowrap;">${new Date(r.ts).toLocaleString("fr-FR")}</td>
      <td>${r.event}</td>
      <td>${r.actor_type ? r.actor_type + " #" + r.actor_id : "—"}</td>
      <td style="font-family:var(--mono); font-size:12px;">${r.ip || "—"}</td>
      <td style="max-width:320px; font-size:12px; color:var(--text-muted);">${esc(JSON.stringify(r.extra || {}))}</td>
    </tr>
  `).join("");
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

async function renderOverview() {
  const el = document.getElementById("view-overview");
  el.innerHTML = `<div class="topbar"><h1>Vue d'ensemble</h1></div><div class="kpi-row" id="ov-kpis"></div>`;
  const data = await aGet("/overview");
  if (!data) return;
  document.getElementById("ov-kpis").innerHTML = `
    <div class="kpi mkt"><div class="label">Leads reçus</div><div class="value">${data.leads}</div></div>
    <div class="kpi auto"><div class="label">Demandes d'audit</div><div class="value">${data.audits}</div></div>
    <div class="kpi gold"><div class="label">Clients actifs</div><div class="value">${data.clients}</div></div>
    <div class="kpi"><div class="label">Partenaires</div><div class="value">${data.partners}</div></div>
    <div class="kpi auto"><div class="label">Factures payées</div><div class="value">${data.invoicesPaid}</div></div>
    <div class="kpi"><div class="label">Factures en attente</div><div class="value">${data.invoicesPending}</div></div>
    <div class="kpi gold"><div class="label">Revenu encaissé</div><div class="value">$${data.revenuePaid}</div></div>
  `;
}

const BOTTLENECK_LABELS = {
  sessions_demarrees: "Sessions démarrées", sessions_qualifiees: "Sessions qualifiées",
  leads_captures: "Leads capturés", rdv_reserves: "RDV réservés",
  entretiens_demarres: "Entretiens démarrés", candidatures_soumises: "Candidatures soumises",
  candidatures_approuvees: "Candidatures approuvées",
};

function renderFunnelCard(title, funnel) {
  if (!funnel.stages.some(s => s.count > 0)) {
    return `<div class="card"><h3>${title}</h3><p class="empty" style="padding:10px 0;">Pas encore de données sur cette période.</p></div>`;
  }
  const stagesHtml = funnel.stages.map(s => `<div class="kpi"><div class="label">${BOTTLENECK_LABELS[s.name] || s.name}</div><div class="value">${s.count}</div></div>`).join("");
  const transitionsHtml = funnel.transitions.map(t => {
    const pct = t.rate == null ? 0 : Math.round(t.rate * 1000) / 10;
    const isBottleneck = funnel.bottleneck && funnel.bottleneck.from === t.from && funnel.bottleneck.to === t.to;
    const color = isBottleneck ? "var(--danger)" : t.degrading ? "var(--gold)" : "var(--ok)";
    const flag = isBottleneck ? ' <span class="badge late">Goulot</span>' : (t.degrading ? ' <span class="badge pending">En dégradation</span>' : "");
    const deltaTxt = t.deltaPoints == null ? "" : ` · ${t.deltaPoints >= 0 ? "+" : ""}${Math.round(t.deltaPoints)} pts vs période précédente`;
    return `
      <div style="margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:6px;">
          <span>${BOTTLENECK_LABELS[t.from] || t.from} → ${BOTTLENECK_LABELS[t.to] || t.to}${flag}</span>
          <span class="meta">${t.rate == null ? "—" : pct + "%"}${deltaTxt}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%; background:${color};"></div></div>
      </div>`;
  }).join("");
  return `<div class="card"><h3>${title}</h3><div class="kpi-row" style="grid-template-columns:repeat(${funnel.stages.length},1fr); margin-bottom:18px;">${stagesHtml}</div>${transitionsHtml}</div>`;
}

async function renderBottlenecks(days) {
  days = days || 30;
  const el = document.getElementById("view-bottlenecks");
  el.innerHTML = `
    <div class="topbar">
      <h1>Goulots d'étranglement</h1>
      <select id="bn-days" style="padding:8px 14px; border-radius:999px; border:1px solid var(--line); background:var(--surface); color:inherit;">
        <option value="7">7 derniers jours</option>
        <option value="30">30 derniers jours</option>
        <option value="90">90 derniers jours</option>
      </select>
    </div>
    <p class="meta" style="margin-bottom:18px;">Repère automatiquement, sur chaque entonnoir, l'étape où le taux de conversion est le plus faible — et si elle s'aggrave par rapport à la période précédente de même durée.</p>
    <div id="bn-cards">Chargement…</div>
  `;
  document.getElementById("bn-days").value = String(days);
  document.getElementById("bn-days").addEventListener("change", (e) => renderBottlenecks(+e.target.value));

  const data = await aGet(`/bottlenecks?days=${days}`);
  if (!data) { document.getElementById("bn-cards").innerHTML = `<p class="empty">Erreur de chargement.</p>`; return; }
  document.getElementById("bn-cards").innerHTML =
    renderFunnelCard("Neuro-Closer — entonnoir commercial", data.funnels.neuro_closer) +
    renderFunnelCard("Gatekeeper — entonnoir de recrutement Créateurs Élite", data.funnels.gatekeeper);
}

const FATIGUE_STATUS = {
  fatigue_probable: { label: "Fatigue probable", cls: "late" },
  a_surveiller: { label: "À surveiller", cls: "pending" },
  sain: { label: "Sain", cls: "ok" },
  donnees_insuffisantes: { label: "Données insuffisantes", cls: "" },
};

async function renderAdFatigue() {
  const el = document.getElementById("view-ad-fatigue");
  el.innerHTML = `
    <div class="topbar"><h1>Fatigue publicitaire (Meta Ads)</h1></div>
    <p class="meta" style="margin-bottom:18px;">Connexion manuelle pour l'instant : le vrai bouton "Se connecter avec Facebook" demande l'App Review de Meta (accès en lecture aux comptes pub de clients tiers) + la Vérification d'Entreprise — en attendant, colle ici l'identifiant du compte pub et un token généré dans Meta Business Manager (idéalement un token "System User", qui n'expire pas).</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Connecter un compte publicitaire</h3>
      <div class="form-grid">
        <div class="field"><label>Client</label><select id="af-client"></select></div>
        <div class="field"><label>Identifiant du compte pub (ex: act_123456789)</label><input id="af-account"></div>
        <div class="field"><label>Libellé (optionnel)</label><input id="af-label" placeholder="ex: Campagnes Instagram"></div>
        <div class="field"><label>Token d'accès Meta</label><input id="af-token" type="password"></div>
      </div>
      <button class="btn" id="af-submit" style="width:auto; padding:11px 22px;">Connecter</button>
      <p class="form-msg" id="af-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Client</th><th>Libellé</th><th>Compte pub</th><th>Statut</th><th>Connecté le</th><th></th></tr></thead><tbody id="af-rows"></tbody></table>
    </div>
    <div id="af-report"></div>
  `;

  const clients = await aGet("/clients");
  document.getElementById("af-client").innerHTML = (clients || []).map(c => `<option value="${c.id}">${c.name}</option>`).join("");

  document.getElementById("af-submit").addEventListener("click", async () => {
    const msg = document.getElementById("af-msg");
    const { ok, data } = await aPost("/client-ad-accounts", {
      clientId: document.getElementById("af-client").value,
      adAccountId: document.getElementById("af-account").value,
      label: document.getElementById("af-label").value,
      accessToken: document.getElementById("af-token").value,
    });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Compte connecté."; renderAdFatigue(); }
    else { msg.className = "form-msg err"; msg.textContent = data.error === "already_connected" ? "Ce compte est déjà connecté pour ce client." : data.error === "client_not_found" ? "Client introuvable." : "Erreur — vérifie que tous les champs sont remplis."; }
  });

  const rows = await aGet("/client-ad-accounts");
  if (!rows || rows.length === 0) { document.getElementById("af-rows").innerHTML = `<tr><td colspan="6" class="empty">Aucun compte publicitaire connecté.</td></tr>`; return; }
  document.getElementById("af-rows").innerHTML = rows.map(r => `
    <tr>
      <td>${r.clientName}</td><td>${r.label || "—"}</td><td>${r.adAccountId}</td>
      <td><span class="badge ${r.status === 'active' ? 'ok' : 'late'}">${r.status === 'active' ? 'Actif' : 'Révoqué'}</span></td>
      <td>${new Date(r.createdAt).toLocaleDateString("fr-FR")}</td>
      <td>${r.status === 'active' ? `
        <button class="dl-btn" data-report="${r.id}">Voir le rapport</button>
        <button class="dl-btn" style="margin-left:6px;" data-manage="${r.id}">Gérer les campagnes</button>
        <button class="dl-btn" style="margin-left:6px; color:var(--danger,#ff6161);" data-revoke="${r.id}">Révoquer</button>
      ` : ""}</td>
    </tr>`).join("");
  // Délégation d'événements : les attributs onclick="..." sont bloqués par la CSP
  // (script-src-attr 'none', voir server.js) — jamais d'attribut inline ici.
  document.getElementById("af-rows").addEventListener("click", (e) => {
    const reportBtn = e.target.closest("[data-report]");
    const manageBtn = e.target.closest("[data-manage]");
    const revokeBtn = e.target.closest("[data-revoke]");
    if (reportBtn) renderFatigueReport(Number(reportBtn.dataset.report));
    else if (manageBtn) renderCampaignManager(Number(manageBtn.dataset.manage));
    else if (revokeBtn) revokeAdAccount(Number(revokeBtn.dataset.revoke));
  });
}

async function revokeAdAccount(id) {
  if (!confirm("Révoquer cette connexion ? Le token stocké sera supprimé.")) return;
  await aPost(`/client-ad-accounts/${id}/revoke`, {});
  renderAdFatigue();
}

async function renderFatigueReport(accountId) {
  const reportEl = document.getElementById("af-report");
  reportEl.innerHTML = `<div class="card"><p class="meta">Chargement du rapport…</p></div>`;
  const data = await aGet(`/client-ad-accounts/${accountId}/fatigue?days=30`);
  if (!data) { reportEl.innerHTML = `<div class="card"><p class="empty">Erreur Meta API — le token est peut-être expiré ou invalide. Reconnecte le compte avec un nouveau token.</p></div>`; return; }
  if (!data.campaigns || data.campaigns.length === 0) {
    reportEl.innerHTML = `<div class="card"><p class="empty">Aucune campagne avec des impressions sur les 30 derniers jours.</p></div>`;
    return;
  }
  reportEl.innerHTML = `<div class="card"><h3 style="margin-bottom:14px;">Rapport — 30 derniers jours</h3>` +
    data.campaigns.map(c => {
      const st = FATIGUE_STATUS[c.status] || FATIGUE_STATUS.donnees_insuffisantes;
      const detail = c.status === "donnees_insuffisantes"
        ? "Pas assez de jours de données pour comparer une tendance."
        : `Fréquence actuelle : ${c.latestFrequency?.toFixed(2)} · CTR : ${c.ctrFirstHalf?.toFixed(2)}% → ${c.ctrSecondHalf?.toFixed(2)}% (${c.ctrDropPercent >= 0 ? "-" : "+"}${Math.abs(c.ctrDropPercent).toFixed(0)}%)`;
      return `
        <div style="margin-bottom:14px; padding-bottom:14px; border-bottom:1px solid var(--line);">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>${esc(c.campaignName)}</strong>
            <span class="badge ${st.cls}">${st.label}</span>
          </div>
          <p class="meta" style="margin-top:4px;">${detail}</p>
        </div>`;
    }).join("") + `</div>`;
}

const AD_REQUEST_STATUS = {
  pending: { label: "En attente d'approbation", cls: "pending" },
  rejected: { label: "Rejetée", cls: "" },
  executed: { label: "Exécutée", cls: "ok" },
  failed: { label: "Échec", cls: "late" },
};

function entityStatusBadge(status) {
  const active = status === "ACTIVE" || status === "active";
  return `<span class="badge ${active ? "ok" : ""}">${active ? "Active" : "En pause"}</span>`;
}

// Les noms de campagne/ad set/annonce viennent de Meta — du texte que n'importe qui
// avec un accès au compte pub a pu saisir, donc non fiable. On ne l'injecte JAMAIS
// directement dans un attribut onclick (une guillemet dans le nom casserait le HTML,
// et sans échappement ce serait une porte ouverte au XSS) : seuls des identifiants
// numériques Meta (sans risque) passent par onclick ; le nom/niveau est retrouvé
// ensuite dans ce cache indexé par id, au moment du clic.
let adEntityCache = new Map();

function indexAdEntities(campaigns) {
  adEntityCache = new Map();
  for (const c of campaigns || []) {
    adEntityCache.set(String(c.id), { level: "campaign", name: c.name, status: c.status });
    for (const as of (c.adsets && c.adsets.data) || []) {
      adEntityCache.set(String(as.id), { level: "adset", name: as.name, status: as.status });
      for (const ad of (as.ads && as.ads.data) || []) {
        adEntityCache.set(String(ad.id), { level: "ad", name: ad.name, status: ad.status });
      }
    }
  }
}

async function renderCampaignManager(accountId) {
  const reportEl = document.getElementById("af-report");
  reportEl.innerHTML = `<div class="card"><p class="meta">Chargement de la structure des campagnes…</p></div>`;
  const data = await aGet(`/client-ad-accounts/${accountId}/campaigns`);
  if (!data) { reportEl.innerHTML = `<div class="card"><p class="empty">Erreur Meta API — le token est peut-être expiré ou invalide.</p></div>`; return; }
  indexAdEntities(data.campaigns);

  const campaignsHtml = (data.campaigns || []).map(c => `
    <div style="margin-bottom:16px; padding-bottom:16px; border-bottom:1px solid var(--line);">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>${esc(c.name)}</strong>
        <span>${entityStatusBadge(c.status)}
          <button class="dl-btn" style="margin-left:8px;" data-request-action="${c.id}">${c.status === 'ACTIVE' ? 'Mettre en pause' : 'Reprendre'}</button>
        </span>
      </div>
      ${(c.adsets && c.adsets.data || []).map(as => `
        <div style="margin:10px 0 0 18px; padding:8px 0 8px 12px; border-left:2px solid var(--line);">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:14px;">
            <span>📁 ${esc(as.name)} ${as.daily_budget ? `· ${(as.daily_budget / 100).toFixed(2)} $/jour` : ""}</span>
            <span>${entityStatusBadge(as.status)}
              <button class="dl-btn" style="margin-left:8px;" data-request-action="${as.id}">${as.status === 'ACTIVE' ? 'Pause' : 'Reprendre'}</button>
              <button class="dl-btn" style="margin-left:6px;" data-budget-change="${as.id}">Changer le budget</button>
            </span>
          </div>
          ${(as.ads && as.ads.data || []).map(ad => `
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:13px; margin:6px 0 0 18px; color:var(--text-muted);">
              <span>🎯 ${esc(ad.name)}</span>
              <span>${entityStatusBadge(ad.status)}
                <button class="dl-btn" style="margin-left:8px;" data-request-action="${ad.id}">${ad.status === 'ACTIVE' ? 'Pause' : 'Reprendre'}</button>
              </span>
            </div>
          `).join("")}
        </div>
      `).join("")}
    </div>
  `).join("") || `<p class="empty">Aucune campagne sur ce compte.</p>`;

  reportEl.innerHTML = `
    <div class="card" id="ad-campaigns-card">
      <h3 style="margin-bottom:4px;">Gérer les campagnes</h3>
      <p class="meta" style="margin-bottom:14px;">Chaque bouton envoie une demande d'approbation sur Discord — rien n'est exécuté sur le compte du client avant un clic "Approuver" sur ce message.</p>
      ${campaignsHtml}
    </div>
    <div class="card" id="ad-requests-card">
      <h3 style="margin-bottom:14px;">Demandes d'action</h3>
      <div id="ad-requests-rows">Chargement…</div>
    </div>
  `;
  // Délégation d'événements : onclick="..." est bloqué par la CSP (script-src-attr 'none').
  document.getElementById("ad-campaigns-card").addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-request-action]");
    const budgetBtn = e.target.closest("[data-budget-change]");
    if (actionBtn) requestAdAction(accountId, actionBtn.dataset.requestAction);
    else if (budgetBtn) promptBudgetChange(accountId, budgetBtn.dataset.budgetChange);
  });
  await renderAdActionRequests(accountId);
}

async function renderAdActionRequests(accountId) {
  const rows = await aGet(`/ad-action-requests?clientAdAccountId=${accountId}`);
  const el = document.getElementById("ad-requests-rows");
  if (!el) return;
  if (!rows || rows.length === 0) { el.innerHTML = `<p class="empty">Aucune demande pour l'instant.</p>`; return; }
  el.innerHTML = rows.map(r => {
    const st = AD_REQUEST_STATUS[r.status] || { label: r.status, cls: "" };
    const actionLabel = r.actionType === "pause" ? "Mise en pause" : r.actionType === "resume" ? "Reprise" : `Budget → ${(r.payload.dailyBudgetCents / 100).toFixed(2)} $/jour`;
    return `
      <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--line); font-size:13px;">
        <span>${esc(actionLabel)} — ${esc(r.entityName || r.entityLevel)} ${r.errorMessage ? `<br><span class="meta">${esc(r.errorMessage)}</span>` : ""}</span>
        <span class="badge ${st.cls}">${st.label}</span>
      </div>`;
  }).join("");
}

async function requestAdAction(accountId, entityId) {
  const entity = adEntityCache.get(String(entityId));
  if (!entity) { alert("Entité introuvable — recharge la liste des campagnes."); return; }
  const actionType = entity.status === "ACTIVE" ? "pause" : "resume";
  if (!confirm(`Envoyer une demande d'approbation Discord pour : ${actionType === 'pause' ? 'mettre en pause' : 'reprendre'} "${entity.name}" ?\n\nRien ne s'exécute avant l'approbation.`)) return;
  const { ok, data } = await aPost("/ad-action-requests", {
    clientAdAccountId: accountId, actionType, entityLevel: entity.level, entityId, entityName: entity.name,
  });
  alert(ok ? "Demande envoyée sur Discord — en attente d'approbation." : `Erreur : ${data.error || "réessaie."}`);
  renderAdActionRequests(accountId);
}

function promptBudgetChange(accountId, adSetId) {
  const entity = adEntityCache.get(String(adSetId));
  if (!entity) { alert("Ad set introuvable — recharge la liste des campagnes."); return; }
  const value = prompt(`Nouveau budget quotidien pour "${entity.name}" (en dollars, ex: 25.00) :`);
  if (!value) return;
  const dollars = Number(value);
  if (!Number.isFinite(dollars) || dollars <= 0) { alert("Montant invalide."); return; }
  (async () => {
    const { ok, data } = await aPost("/ad-action-requests", {
      clientAdAccountId: accountId, actionType: "set_daily_budget", entityLevel: "adset",
      entityId: adSetId, entityName: entity.name, dailyBudgetCents: Math.round(dollars * 100),
    });
    alert(ok ? "Demande de changement de budget envoyée sur Discord — en attente d'approbation." : `Erreur : ${data.error || "réessaie."}`);
    renderAdActionRequests(accountId);
  })();
}

const AI_DECISION_LABELS = {
  lead_captured: "Lead capturé",
  pending_hitl: "Approbation en attente (score élevé)",
  refuse_auto: "Refus automatique",
  manuel: "Escaladé pour révision manuelle",
};
const AI_AGENT_LABELS = { neuro_closer: "Neuro-Closer", gatekeeper: "Gatekeeper" };

async function renderAiDecisions(agent) {
  agent = agent || "";
  const el = document.getElementById("view-ai-decisions");
  el.innerHTML = `
    <div class="topbar">
      <h1>Décisions IA</h1>
      <select id="aid-agent" style="padding:8px 14px; border-radius:999px; border:1px solid var(--line); background:var(--surface); color:inherit;">
        <option value="">Tous les agents</option>
        <option value="neuro_closer">Neuro-Closer</option>
        <option value="gatekeeper">Gatekeeper</option>
      </select>
    </div>
    <p class="meta" style="margin-bottom:18px;">Le "pourquoi" de chaque décision significative, fourni par le modèle lui-même au moment où il l'a prise — pas une reconstitution après coup.</p>
    <div id="aid-rows">Chargement…</div>
  `;
  document.getElementById("aid-agent").value = agent;
  document.getElementById("aid-agent").addEventListener("change", (e) => renderAiDecisions(e.target.value));

  const rows = await aGet(`/ai-decisions${agent ? "?agent=" + agent : ""}`);
  const rowsEl = document.getElementById("aid-rows");
  if (!rows) { rowsEl.innerHTML = `<p class="empty">Erreur de chargement.</p>`; return; }
  if (rows.length === 0) { rowsEl.innerHTML = `<p class="empty">Aucune décision enregistrée pour l'instant.</p>`; return; }

  rowsEl.innerHTML = rows.map(r => {
    const details = Object.entries(r.details || {})
      .filter(([k]) => k !== "scoreBreakdown" && k !== "applicationId")
      .map(([k, v]) => `${esc(k)} : ${esc(typeof v === "object" ? JSON.stringify(v) : String(v))}`)
      .join(" · ");
    const breakdown = r.details && r.details.scoreBreakdown && Object.keys(r.details.scoreBreakdown).length
      ? ` (niche ${r.details.scoreBreakdown.nicheFit ?? "—"} / engagement ${r.details.scoreBreakdown.engagement ?? "—"} / pro ${r.details.scoreBreakdown.professionalism ?? "—"} / géo ${r.details.scoreBreakdown.geographicFit ?? "—"})`
      : "";
    return `
      <div class="card" style="margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <span><span class="badge ${r.agent === "gatekeeper" ? "auto" : "mkt"}">${esc(AI_AGENT_LABELS[r.agent] || r.agent)}</span>
                <strong style="margin-left:8px;">${esc(AI_DECISION_LABELS[r.decision] || r.decision)}</strong></span>
          <span class="meta">${new Date(r.createdAt).toLocaleString("fr-FR")} · session #${r.sessionId} · ${esc(r.model)}</span>
        </div>
        <p style="margin-bottom:6px;">${esc(r.reasoning) || '<span class="meta">(aucun raisonnement fourni)</span>'}</p>
        <p class="meta">${details}${breakdown}</p>
      </div>`;
  }).join("");
}

function timeAgo(dateStr) {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (seconds < 60) return `il y a ${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.round(minutes / 60)} h`;
}

// "Temps réel" = rafraîchissement automatique toutes les 4s (voir stopAllPolling dans
// loadView) — pas un WebSocket/SSE avec push serveur (voir le commentaire de la route
// GET /active-conversations côté serveur pour le pourquoi). "Actif" = dernière activité
// récente, pas une vraie présence en ligne : il n'y a pas de connexion persistante ici.
async function renderLiveConversations() {
  const el = document.getElementById("view-live-conversations");
  el.innerHTML = `
    <div class="topbar">
      <h1>Conversations IA en direct</h1>
      <span class="meta" id="lc-updated"></span>
    </div>
    <p class="meta" style="margin-bottom:18px;">Sessions avec une activité dans les 5 dernières minutes — actualisé automatiquement toutes les 4 secondes.</p>
    <div id="lc-rows">Chargement…</div>
  `;

  async function tick() {
    const data = await aGet("/active-conversations");
    const rowsEl = document.getElementById("lc-rows");
    if (!rowsEl) return; // la vue a changé entre-temps
    document.getElementById("lc-updated").textContent = "Mis à jour " + new Date().toLocaleTimeString("fr-FR");
    if (!data) { rowsEl.innerHTML = `<p class="empty">Erreur de chargement.</p>`; return; }
    if (data.conversations.length === 0) { rowsEl.innerHTML = `<p class="empty">Aucune conversation active en ce moment.</p>`; return; }

    rowsEl.innerHTML = data.conversations.map(c => {
      const label = c.agent === "gatekeeper" ? "Gatekeeper" : "Neuro-Closer";
      const context = c.agent === "gatekeeper"
        ? ""
        : [c.sector, c.pole, c.contactName].filter(Boolean).map(esc).join(" · ");
      return `
        <div class="card" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:16px;">
          <div>
            <span class="badge ${c.agent === "gatekeeper" ? "auto" : "mkt"}">${label}</span>
            <strong style="margin-left:8px;">Session #${c.id}</strong>
            ${context ? `<span class="meta" style="margin-left:8px;">${context}</span>` : ""}
            <p class="meta" style="margin-top:6px; max-width:520px;">${esc(c.lastMessage) || "(aucun message)"}</p>
          </div>
          <div style="text-align:right; white-space:nowrap;">
            <div class="meta">${c.messageCount} message${c.messageCount > 1 ? "s" : ""}</div>
            <div class="meta">${timeAgo(c.updatedAt)}</div>
          </div>
        </div>`;
    }).join("");
  }

  await tick();
  activePolls.push(setInterval(tick, 4000));
}

// Coupe-circuit budgétaire : seule la portée agence est exercée aujourd'hui (voir
// server/lib/budgetGuard.js) — pas de sélecteur de client dans cette interface tant
// qu'aucun agent IA par client n'existe.
async function renderAiBudget() {
  const el = document.getElementById("view-ai-budget");
  el.innerHTML = `
    <div class="topbar"><h1>Budget IA</h1></div>
    <p class="meta" style="margin-bottom:18px;">Coupe-circuit : au-delà de la limite mensuelle, les agents Neuro-Closer et Gatekeeper refusent les nouveaux messages (réponse neutre pour le visiteur) plutôt que de continuer à dépenser. Sans limite configurée, aucune coupure — comportement normal.</p>
    <div class="card" id="aib-status">Chargement…</div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Définir la limite mensuelle</h3>
      <div class="form-grid">
        <div class="field"><label>Limite mensuelle (USD)</label><input id="aib-limit" type="number" min="0.01" step="0.01" placeholder="ex: 50.00"></div>
      </div>
      <button class="btn" id="aib-submit" style="width:auto; padding:11px 22px;">Enregistrer</button>
      <p class="form-msg" id="aib-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Agent</th><th>Modèle</th><th>Appels</th><th>Tokens (entrée/sortie)</th><th>Coût</th></tr></thead><tbody id="aib-breakdown"></tbody></table>
    </div>
  `;

  document.getElementById("aib-submit").addEventListener("click", async () => {
    const msg = document.getElementById("aib-msg");
    const value = Number(document.getElementById("aib-limit").value);
    if (!Number.isFinite(value) || value <= 0) {
      msg.style.display = "block"; msg.className = "form-msg err"; msg.textContent = "Montant invalide.";
      return;
    }
    const { ok, data } = await aPost("/ai-budget", { scopeType: "agency", scopeId: "default", monthlyLimitUsd: value });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Limite enregistrée."; renderAiBudget(); }
    else { msg.className = "form-msg err"; msg.textContent = `Erreur : ${data.error || "réessaie."}`; }
  });

  const data = await aGet("/ai-budget?scopeType=agency&scopeId=default");
  const statusEl = document.getElementById("aib-status");
  if (!data) { statusEl.innerHTML = `<p class="empty">Erreur de chargement.</p>`; return; }

  document.getElementById("aib-limit").value = data.monthlyLimitUsd || "";

  if (data.monthlyLimitUsd === null) {
    statusEl.innerHTML = `<h3 style="margin-bottom:6px;">Dépense ce mois-ci : $${data.spentThisMonth.toFixed(2)}</h3><p class="meta">Aucune limite configurée — le coupe-circuit est inactif.</p>`;
  } else {
    const pct = Math.min(100, (data.spentThisMonth / data.monthlyLimitUsd) * 100);
    const color = pct >= 100 ? "var(--danger)" : pct >= 70 ? "var(--gold)" : "var(--ok)";
    statusEl.innerHTML = `
      <h3 style="margin-bottom:6px;">$${data.spentThisMonth.toFixed(2)} / $${data.monthlyLimitUsd.toFixed(2)} ce mois-ci</h3>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%; background:${color};"></div></div>
      ${pct >= 100 ? '<p class="meta" style="color:var(--danger); margin-top:8px;">Coupe-circuit actif — les agents refusent les nouveaux messages jusqu\'au mois prochain (ou une limite plus haute).</p>' : ""}
    `;
  }

  document.getElementById("aib-breakdown").innerHTML = data.breakdown.length === 0
    ? `<tr><td colspan="5" class="empty">Aucun appel ce mois-ci.</td></tr>`
    : data.breakdown.map(b => `
        <tr><td>${esc(b.agent)}</td><td>${esc(b.model)}</td><td>${b.calls}</td>
            <td>${Number(b.inputTokens).toLocaleString("fr-FR")} / ${Number(b.outputTokens).toLocaleString("fr-FR")}</td>
            <td>$${Number(b.costUsd).toFixed(4)}</td></tr>
      `).join("");
}

async function renderLeads() {
  const el = document.getElementById("view-leads");
  el.innerHTML = `<div class="topbar"><h1>Leads (formulaire de contact + Neuro-Closer)</h1></div><p class="meta" style="margin-bottom:14px;">Dédoublonnage automatique : un même email qui revient (n'importe quelle source, n'importe quelle date) reste une seule ligne ici — son historique complet est visible en dépliant "Vu Nx".</p><div class="card" style="padding:0; overflow:hidden;"><table><thead><tr><th>Nom</th><th>Email</th><th>Entreprise</th><th>Intérêt</th><th>Message</th><th>Vu</th><th>Dernière fois</th></tr></thead><tbody id="leads-rows"></tbody></table></div><div class="empty" id="leads-empty" style="display:none;">Aucun lead pour l'instant.</div>`;
  const rows = await aGet("/leads");
  if (!rows || rows.length === 0) { document.getElementById("leads-empty").style.display = "block"; return; }
  document.getElementById("leads-rows").innerHTML = rows.map(l => `
    <tr>
      <td>${l.name}</td><td>${l.email}</td><td>${l.company || "—"}</td><td>${l.branch}</td>
      <td style="max-width:260px;">${l.message}</td>
      <td>${l.occurrenceCount > 1 ? `<span class="badge pending" style="cursor:pointer;" data-toggle-history="${l.id}">Vu ${l.occurrenceCount}x ▾</span>` : `<span class="badge">1x</span>`}</td>
      <td>${new Date(l.lastSeenAt).toLocaleDateString("fr-FR")}</td>
    </tr>
    ${l.occurrenceCount > 1 ? `
      <tr id="lead-history-${l.id}" style="display:none;"><td colspan="7" style="background:var(--surface-2);">
        ${l.history.map(h => `<div style="padding:6px 0; border-bottom:1px solid var(--line);"><strong>${new Date(h.created_at).toLocaleDateString("fr-FR")}</strong> (${h.source || 'contact_form'}) — ${h.message}</div>`).join("")}
      </td></tr>
    ` : ""}
  `).join("");

  // Délégation d'événements : onclick="..." est bloqué par la CSP (script-src-attr 'none').
  document.getElementById("leads-rows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-toggle-history]");
    if (!btn) return;
    const row = document.getElementById(`lead-history-${btn.dataset.toggleHistory}`);
    if (row) row.style.display = row.style.display === "none" ? "table-row" : "none";
  });
}

async function renderAudits() {
  const el = document.getElementById("view-audits");
  el.innerHTML = `<div class="topbar"><h1>Demandes d'Audit Boomerang</h1></div><div class="card" style="padding:0; overflow:hidden;"><table><thead><tr><th>Entreprise</th><th>Site</th><th>Défi</th><th>CA/mois</th><th>Zoom ?</th><th>Type d'audit</th><th>Email</th></tr></thead><tbody id="audits-rows"></tbody></table></div><div class="empty" id="audits-empty" style="display:none;">Aucune demande pour l'instant.</div>`;
  const rows = await aGet("/audits");
  if (!rows || rows.length === 0) { document.getElementById("audits-empty").style.display = "block"; return; }
  document.getElementById("audits-rows").innerHTML = rows.map(a => `
    <tr><td>${a.company}</td><td>${a.website || "—"}</td><td>${a.challenge || "—"}</td><td>${a.revenue}</td><td>${a.wantsZoom ? "Oui" : "Non" + (a.objection ? " (" + a.objection + ")" : "")}</td><td><span class="badge ${a.auditType === 'standard' ? '' : 'pending'}">${a.auditType === 'standard' ? 'Standard' : 'Vidéo perso 48h'}</span></td><td>${a.email}</td></tr>
  `).join("");
}

// Agences locataires (isolation multi-tenant Mastra) — voir server/mastra/,
// server/middleware/agencyAuth.js. La clé API n'est affichée QU'UNE SEULE FOIS
// (création ou rotation) : seul son hash est conservé côté serveur, impossible de
// la retrouver après coup — même principe que les mots de passe temporaires.
async function renderAgencies() {
  const el = document.getElementById("view-agencies");
  el.innerHTML = `
    <div class="topbar"><h1>Agences (Mastra)</h1></div>
    <p class="meta" style="margin-bottom:18px;">Une agence locataire reçoit une clé API (en-tête X-Agency-Key) pour utiliser le RAG et l'agent Neuro-Closer Mastra de façon isolée — ses documents et conversations ne sont jamais visibles d'une autre agence.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer une agence</h3>
      <div class="form-grid">
        <div class="field"><label>Nom de l'agence</label><input id="ag-name" placeholder="ex: Agence Partenaire XYZ"></div>
      </div>
      <button class="btn" id="ag-submit" style="width:auto; padding:11px 22px;">Créer</button>
      <p class="form-msg" id="ag-msg"></p>
      <div id="ag-key-reveal" style="display:none; margin-top:14px; padding:14px; border-radius:var(--radius); border:1px solid var(--gold); background:var(--surface-2);">
        <p style="margin-bottom:8px; color:var(--gold); font-weight:600;">⚠️ Copie cette clé maintenant — elle ne sera plus jamais affichée.</p>
        <code id="ag-key-value" style="display:block; word-break:break-all; font-family:var(--mono); font-size:13px;"></code>
      </div>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Agence</th><th>Clients</th><th>Créée le</th><th>Dernière utilisation (clé)</th><th></th></tr></thead><tbody id="ag-rows"></tbody></table>
    </div>
    <div class="empty" id="ag-empty" style="display:none;">Aucune agence pour l'instant.</div>
  `;

  function showKey(apiKey) {
    document.getElementById("ag-key-value").textContent = apiKey;
    document.getElementById("ag-key-reveal").style.display = "block";
  }

  document.getElementById("ag-submit").addEventListener("click", async () => {
    const msg = document.getElementById("ag-msg");
    const name = document.getElementById("ag-name").value;
    const { ok, data } = await aPost("/agencies", { name });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Agence créée.";
      document.getElementById("ag-name").value = "";
      // Rafraîchit UNIQUEMENT le tableau (pas renderAgencies() en entier, qui
      // reconstruirait #ag-key-reveal et effacerait la clé qu'on vient d'afficher).
      await loadAgencyRows();
      showKey(data.apiKey);
    } else {
      msg.className = "form-msg err"; msg.textContent = data.error === "name_taken" ? "Ce nom d'agence est déjà utilisé." : "Erreur — vérifie le nom.";
    }
  });

  async function loadAgencyRows() {
    const rows = await aGet("/agencies");
    const emptyEl = document.getElementById("ag-empty");
    if (!rows || rows.length === 0) { emptyEl.style.display = "block"; return; }
    emptyEl.style.display = "none";
    document.getElementById("ag-rows").innerHTML = rows.map(a => `
      <tr>
        <td>${esc(a.name)}</td><td>${a.clientCount}</td><td>${new Date(a.createdAt).toLocaleDateString("fr-FR")}</td>
        <td>${a.lastUsedAt ? new Date(a.lastUsedAt).toLocaleString("fr-FR") : '<span class="meta">Jamais utilisée</span>'}</td>
        <td><button class="dl-btn" data-rotate-key="${a.id}">Régénérer la clé</button></td>
      </tr>
    `).join("");
  }

  // Délégation d'événements, posée UNE fois sur le conteneur (survit aux
  // rafraîchissements de loadAgencyRows) : onclick="..." est bloqué par la CSP
  // (script-src-attr 'none').
  document.getElementById("ag-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-rotate-key]");
    if (!btn) return;
    if (!confirm("Régénérer la clé API de cette agence ? L'ancienne clé cessera immédiatement de fonctionner.")) return;
    const { ok, data } = await aPost(`/agencies/${btn.dataset.rotateKey}/rotate-key`, {});
    if (ok) showKey(data.apiKey);
    else alert(`Erreur : ${data.error || "réessaie."}`);
  });

  await loadAgencyRows();
}

const CHURN_LEVEL_LABEL = { sain: "Sain", faible: "Risque faible", moyen: "Risque moyen", eleve: "Risque élevé" };
const CHURN_LEVEL_CLASS = { sain: "ok", faible: "", moyen: "pending", eleve: "late" };

// Risque de désabonnement — voir server/lib/churnRisk.js : trois signaux réels
// (facture en retard, aucun projet actif, aucun rendez-vous à venir), montrés
// explicitement, pas un score opaque.
function churnTrendLabel(r) {
  if (!r.trend) return `<span class="meta">Historique insuffisant (${r.historyDays}j)</span>`;
  const d = r.trend.deltaSincePoints;
  if (d > 0) return `<span style="color:var(--danger);">▲ +${d} pts / ${r.trend.deltaSinceDays}j</span>`;
  if (d < 0) return `<span style="color:var(--ok);">▼ ${d} pts / ${r.trend.deltaSinceDays}j</span>`;
  return `<span class="meta">Stable / ${r.trend.deltaSinceDays}j</span>`;
}

async function renderChurnRisk() {
  const el = document.getElementById("view-churn-risk");
  el.innerHTML = `
    <div class="topbar"><h1>Risque de désabonnement</h1></div>
    <p class="meta" style="margin-bottom:18px;">Basé sur trois signaux réels par client : facture en retard de paiement, aucun projet actuellement en cours, aucun rendez-vous de calendrier à venir. La tendance se construit jour après jour (balayage quotidien) — pas de recul les tout premiers jours, c'est normal. Pas une prédiction — une alerte à vérifier toi-même.</p>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Client</th><th>Niveau</th><th>Score</th><th>Tendance</th><th>Facteurs détectés</th></tr></thead><tbody id="churn-rows"></tbody></table>
    </div>
    <div class="empty" id="churn-empty" style="display:none;">Aucun client actif pour l'instant.</div>
    <div class="card" style="margin-top:18px;">
      <h3 style="margin-bottom:6px;">Brouillons de relance (agent Mastra)</h3>
      <p class="meta" style="margin-bottom:14px;">Rédigés automatiquement quand un client franchit le seuil de 50/100 — jamais envoyés automatiquement (aucun canal d'envoi réel configuré). À relire, puis envoyer toi-même par email/WhatsApp/appel et marquer ci-dessous.</p>
      <div id="churn-outreach-rows">Chargement…</div>
    </div>
  `;

  const rows = await aGet("/churn-risk");
  if (!rows || rows.length === 0) { document.getElementById("churn-empty").style.display = "block"; }
  else {
    document.getElementById("churn-rows").innerHTML = rows.map(r => `
      <tr>
        <td>${esc(r.name)}</td>
        <td><span class="badge ${CHURN_LEVEL_CLASS[r.level] || ""}">${CHURN_LEVEL_LABEL[r.level] || r.level}</span></td>
        <td>${r.score}/100</td>
        <td>${churnTrendLabel(r)}</td>
        <td>${r.factors.length === 0 ? "—" : r.factors.map(f => esc(f.label)).join(" · ")}</td>
      </tr>
    `).join("");
  }

  await renderChurnOutreach();

  document.getElementById("churn-outreach-rows").addEventListener("click", async (e) => {
    const sentBtn = e.target.closest("[data-mark-sent]");
    const dismissBtn = e.target.closest("[data-dismiss]");
    if (sentBtn) {
      await aPost(`/churn-outreach/${sentBtn.dataset.markSent}/mark-sent`, {});
      renderChurnOutreach();
    } else if (dismissBtn) {
      if (!confirm("Ignorer ce brouillon ? Il ne sera plus proposé pour cette alerte.")) return;
      await aPost(`/churn-outreach/${dismissBtn.dataset.dismiss}/dismiss`, {});
      renderChurnOutreach();
    }
  });
}

async function renderChurnOutreach() {
  const container = document.getElementById("churn-outreach-rows");
  const rows = await aGet("/churn-outreach");
  if (!rows || rows.length === 0) { container.innerHTML = `<p class="empty">Aucun brouillon pour l'instant.</p>`; return; }

  const statusLabel = { pending_review: "À relire", sent: "Envoyé", dismissed: "Ignoré" };
  const statusClass = { pending_review: "pending", sent: "ok", dismissed: "" };

  container.innerHTML = rows.map(o => `
    <div style="padding:12px 0; border-bottom:1px solid var(--line);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong>${esc(o.clientName)}</strong> <span class="meta">(score déclencheur : ${o.triggerScore}/100, ${new Date(o.createdAt).toLocaleDateString("fr-FR")})</span>
        <span class="badge ${statusClass[o.status] || ""}">${statusLabel[o.status] || o.status}</span>
      </div>
      <p style="font-size:14px; white-space:pre-wrap; margin-bottom:8px;">${esc(o.draftMessage)}</p>
      ${o.status === "pending_review" ? `
        <button class="dl-btn" data-mark-sent="${o.id}">Marquer comme envoyé</button>
        <button class="dl-btn" style="margin-left:6px;" data-dismiss="${o.id}">Ignorer</button>
      ` : ""}
    </div>
  `).join("");
}

async function renderClients() {
  const el = document.getElementById("view-clients");
  el.innerHTML = `
    <div class="topbar"><h1>Clients</h1></div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer un nouveau client</h3>
      <div class="form-grid">
        <div class="field"><label>Nom de l'entreprise</label><input id="cl-company"></div>
        <div class="field"><label>Nom du contact</label><input id="cl-contact"></div>
        <div class="field"><label>Email de connexion</label><input id="cl-email" type="email"></div>
        <div class="field"><label>Mot de passe (min. 8 caractères)</label><input id="cl-password" type="text"></div>
        <div class="field"><label>Agence</label><select id="cl-agency"></select></div>
      </div>
      <button class="btn" id="cl-submit" style="width:auto; padding:11px 22px;">Créer le client</button>
      <p class="form-msg" id="cl-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Entreprise</th><th>Email de connexion</th><th>Statut</th><th>Total facturé</th><th>Blueprint sectoriel 1-clic</th></tr></thead><tbody id="clients-rows"></tbody></table>
    </div>`;

  const agencies = await aGet("/agencies");
  document.getElementById("cl-agency").innerHTML = (agencies || []).map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("");

  document.getElementById("cl-submit").addEventListener("click", async () => {
    const msg = document.getElementById("cl-msg");
    const { ok, data } = await aPost("/clients", {
      companyName: document.getElementById("cl-company").value,
      contactName: document.getElementById("cl-contact").value,
      email: document.getElementById("cl-email").value,
      password: document.getElementById("cl-password").value,
      agencyId: document.getElementById("cl-agency").value,
    });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Client créé — il peut se connecter sur /app/ avec ces identifiants."; renderClients(); }
    else { msg.className = "form-msg err"; msg.textContent = data.error === "email_taken" ? "Cet email est déjà utilisé." : "Erreur — vérifie que tous les champs sont remplis (mot de passe 8+ caractères)."; }
  });

  const [rows, sectors] = await Promise.all([aGet("/clients"), aGet("/sector-blueprints")]);
  const sectorOptions = (sectors || []).map(s => `<option value="${s.key}">${esc(s.label)}</option>`).join("");
  if (rows) {
    document.getElementById("clients-rows").innerHTML = rows.map(c => `
      <tr>
        <td>${c.name}</td><td>${c.loginEmail || "—"}</td><td><span class="badge ${c.status === 'active' ? 'ok' : 'late'}">${c.status}</span></td><td>$${c.totalInvoiced}</td>
        <td style="white-space:nowrap;">
          <select id="bp-sector-${c.id}" style="padding:5px 8px; border-radius:999px; border:1px solid var(--line); background:var(--surface); color:inherit; font-size:12px;">${sectorOptions}</select>
          <button class="dl-btn" style="margin-left:6px;" data-apply-blueprint="${c.id}">Appliquer</button>
        </td>
      </tr>
    `).join("");
    // Délégation d'événements : onclick="..." est bloqué par la CSP (script-src-attr 'none').
    document.getElementById("clients-rows").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-apply-blueprint]");
      if (btn) applyBlueprint(Number(btn.dataset.applyBlueprint));
    });
  }
}

async function applyBlueprint(clientId) {
  const select = document.getElementById(`bp-sector-${clientId}`);
  const sector = select.value;
  const label = select.options[select.selectedIndex].textContent;
  if (!confirm(`Appliquer le plan de départ "${label}" à ce client ?\n\nCrée des projets, livrables et rendez-vous de calendrier directement visibles dans son Espace Client.`)) return;
  const { ok, data } = await aPost(`/clients/${clientId}/apply-blueprint`, { sector });
  if (ok) alert(`Plan appliqué : ${data.projectsCreated} projet(s), ${data.deliverablesCreated} livrable(s), ${data.calendarItemsCreated} rendez-vous de calendrier créés.`);
  else alert(`Erreur : ${data.error || "réessaie."}`);
}

async function renderPartners() {
  const el = document.getElementById("view-partners");
  el.innerHTML = `
    <div class="topbar"><h1>Partenaires</h1></div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer un nouveau partenaire</h3>
      <div class="form-grid">
        <div class="field"><label>Nom</label><input id="pt-name"></div>
        <div class="field"><label>Email de connexion</label><input id="pt-email" type="email"></div>
        <div class="field"><label>Mot de passe (min. 8 caractères)</label><input id="pt-password" type="text"></div>
        <div class="field"><label>Rôle</label><input id="pt-role" placeholder="ex: Closer régional"></div>
        <div class="field"><label>Département</label><input id="pt-dept" placeholder="ex: Ouest"></div>
        <div class="field"><label>Taux de commission (%)</label><input id="pt-rate" type="number" value="10"></div>
      </div>
      <button class="btn" id="pt-submit" style="width:auto; padding:11px 22px;">Créer le partenaire</button>
      <p class="form-msg" id="pt-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Nom</th><th>Email</th><th>Rôle</th><th>Département</th><th>Taux</th><th>Commissions liées</th></tr></thead><tbody id="partners-rows"></tbody></table>
    </div>`;

  document.getElementById("pt-submit").addEventListener("click", async () => {
    const msg = document.getElementById("pt-msg");
    const { ok, data } = await aPost("/partners", {
      name: document.getElementById("pt-name").value,
      email: document.getElementById("pt-email").value,
      password: document.getElementById("pt-password").value,
      role: document.getElementById("pt-role").value,
      department: document.getElementById("pt-dept").value,
      commissionRate: document.getElementById("pt-rate").value,
    });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Partenaire créé — il peut se connecter sur /partner/ avec ces identifiants."; renderPartners(); }
    else { msg.className = "form-msg err"; msg.textContent = data.error === "email_taken" ? "Cet email est déjà utilisé." : "Erreur — vérifie tous les champs."; }
  });

  const rows = await aGet("/partners");
  if (rows) {
    document.getElementById("partners-rows").innerHTML = rows.map(p => `
      <tr><td>${p.name}</td><td>${p.email}</td><td>${p.role}</td><td>${p.department || "—"}</td><td>${p.commissionRate}%</td><td>${p.commissionCount}</td></tr>
    `).join("");
  }
}

async function renderCommissions() {
  const el = document.getElementById("view-commissions");
  el.innerHTML = `
    <div class="topbar"><h1>Commissions</h1></div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Lier une commission à une facture</h3>
      <div class="form-grid">
        <div class="field"><label>Partenaire</label><select id="cm-partner"></select></div>
        <div class="field"><label>Facture</label><select id="cm-invoice"></select></div>
      </div>
      <div class="field" style="margin-bottom:16px;"><label>Description (optionnel)</label><input id="cm-desc" placeholder="ex: Signature client X"></div>
      <button class="btn" id="cm-submit" style="width:auto; padding:11px 22px;">Créer la commission</button>
      <p class="form-msg" id="cm-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Partenaire</th><th>Facture</th><th>Montant</th><th>Commission</th><th>Statut</th><th></th></tr></thead><tbody id="comm-rows"></tbody></table>
    </div>`;

  const [partners, invoices] = await Promise.all([aGet("/partners"), aGet("/invoices")]);
  const partnerSel = document.getElementById("cm-partner");
  const invoiceSel = document.getElementById("cm-invoice");
  if (partners) partnerSel.innerHTML = partners.map(p => `<option value="${p.id}">${p.name} (${p.commissionRate}%)</option>`).join("");
  if (invoices) invoiceSel.innerHTML = invoices.map(i => `<option value="${i.id}">${i.code} — ${i.client} — ${i.amount} ${i.currency} (${i.status})</option>`).join("");

  document.getElementById("cm-submit").addEventListener("click", async () => {
    const msg = document.getElementById("cm-msg");
    const { ok, data } = await aPost("/commissions", {
      partnerId: partnerSel.value, invoiceId: invoiceSel.value,
      description: document.getElementById("cm-desc").value,
    });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Commission créée."; renderCommissions(); }
    else { msg.className = "form-msg err"; msg.textContent = "Erreur — réessaie."; }
  });

  const rows = await aGet("/commissions");
  if (rows) {
    document.getElementById("comm-rows").innerHTML = rows.map(r => `
      <tr>
        <td>${r.partner}</td><td>${r.invoiceCode}</td><td>${r.amount} ${r.currency}</td>
        <td style="color:var(--gold); font-weight:700;">$${r.commission}</td>
        <td><span class="badge ${STATUS_CLASS[r.status]}">${STATUS_LABEL[r.status]}</span></td>
        <td>${r.status === 'due' ? `<button class="dl-btn" data-mark-paid="${r.id}">Marquer versé</button>` : ""}</td>
      </tr>
    `).join("");
    // Event delegation instead of inline onclick — inline handlers are blocked
    // by the Content-Security-Policy (script-src-attr 'none').
    document.getElementById("comm-rows").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mark-paid]");
      if (btn) markPaid(Number(btn.dataset.markPaid));
    });
  }
}

async function markPaid(id) {
  await aPost(`/commissions/${id}/mark-paid`, {});
  renderCommissions();
}

const INVOICE_STATUS_LABEL = { paid: "Payée", pending: "En attente", late: "En retard" };
const INVOICE_STATUS_CLASS = { paid: "ok", pending: "pending", late: "late" };

function updateAccountingExportLinks() {
  const from = document.getElementById("exp-from").value;
  const to = document.getElementById("exp-to").value;
  const qs = (fmt) => {
    const params = new URLSearchParams({ format: fmt });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return `${API}/admin/accounting-export?${params.toString()}`;
  };
  document.getElementById("exp-csv").href = qs("csv");
  document.getElementById("exp-json").href = qs("json");
}

async function renderInvoicesLedger() {
  const el = document.getElementById("view-invoices");
  el.innerHTML = `
    <div class="topbar"><h1>Grand livre (factures)</h1></div>
    <p class="meta" style="margin-bottom:18px;">Pour chaque facture, ventile le montant entre budget publicitaire (reversé tel quel aux plateformes pub pour le client) et honoraires agence (la gestion Zile Group) — visible directement dans l'Espace Client, pas seulement en interne.</p>
    <div class="card">
      <h3 style="margin-bottom:6px;">Export comptable 1-clic</h3>
      <p class="meta" style="margin-bottom:14px;">Factures (ventilées honoraires/budget pub), commissions partenaires et coûts d'API Claude, normalisés en un seul journal comptable. Laisse les dates vides pour tout exporter.</p>
      <div class="form-grid">
        <div class="field"><label>Du (optionnel)</label><input id="exp-from" type="date"></div>
        <div class="field"><label>Au (optionnel)</label><input id="exp-to" type="date"></div>
      </div>
      <a class="btn" id="exp-csv" style="display:inline-block; width:auto; padding:11px 22px; text-decoration:none; text-align:center;" download>Télécharger CSV</a>
      <a class="btn" id="exp-json" style="display:inline-block; width:auto; padding:11px 22px; text-decoration:none; text-align:center; margin-left:10px; background:var(--surface-2); color:inherit;" download>Télécharger JSON</a>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Facture</th><th>Client</th><th>Montant</th><th>Statut</th><th>Budget pub</th><th>Honoraires</th><th></th></tr></thead><tbody id="inv-rows"></tbody></table>
    </div>
    <div class="empty" id="inv-empty" style="display:none;">Aucune facture pour l'instant.</div>
  `;
  updateAccountingExportLinks();
  document.getElementById("exp-from").addEventListener("change", updateAccountingExportLinks);
  document.getElementById("exp-to").addEventListener("change", updateAccountingExportLinks);

  const rows = await aGet("/invoices");
  if (!rows || rows.length === 0) { document.getElementById("inv-empty").style.display = "block"; return; }

  document.getElementById("inv-rows").innerHTML = rows.map(i => `
    <tr>
      <td>${esc(i.code)}</td><td>${esc(i.client)}</td><td>${i.amount.toFixed(2)} ${i.currency}</td>
      <td><span class="badge ${INVOICE_STATUS_CLASS[i.status] || ""}">${INVOICE_STATUS_LABEL[i.status] || i.status}</span></td>
      <td>${i.adBudgetUsd !== null ? `$${i.adBudgetUsd.toFixed(2)}` : "—"}</td>
      <td>${i.agencyFeeUsd !== null ? `$${i.agencyFeeUsd.toFixed(2)}` : "—"}</td>
      <td><button class="dl-btn" data-edit-breakdown="${i.id}" data-amount="${i.amount}" data-ad-budget="${i.adBudgetUsd ?? ""}" data-agency-fee="${i.agencyFeeUsd ?? ""}">${i.adBudgetUsd !== null ? "Modifier" : "Ventiler"}</button></td>
    </tr>
  `).join("");

  // Délégation d'événements : onclick="..." est bloqué par la CSP (script-src-attr 'none').
  document.getElementById("inv-rows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-edit-breakdown]");
    if (!btn) return;
    const amount = Number(btn.dataset.amount);
    const currentAdBudget = btn.dataset.adBudget !== "" ? btn.dataset.adBudget : amount.toFixed(2);
    const adBudgetStr = prompt(`Budget publicitaire sur un total de ${amount.toFixed(2)} $ :`, currentAdBudget);
    if (adBudgetStr === null) return;
    const adBudgetUsd = Number(adBudgetStr);
    if (!Number.isFinite(adBudgetUsd) || adBudgetUsd < 0 || adBudgetUsd > amount) { alert("Montant invalide."); return; }
    const agencyFeeUsd = Math.round((amount - adBudgetUsd) * 100) / 100;
    if (!confirm(`Budget publicitaire : ${adBudgetUsd.toFixed(2)} $\nHonoraires agence : ${agencyFeeUsd.toFixed(2)} $\n\nConfirmer ?`)) return;
    (async () => {
      const { ok, data } = await aPost(`/invoices/${btn.dataset.editBreakdown}/breakdown`, { adBudgetUsd, agencyFeeUsd });
      if (ok) renderInvoicesLedger();
      else alert(`Erreur : ${data.error || "réessaie."}`);
    })();
  });
}

async function renderCounters() {
  const el = document.getElementById("view-counters");
  el.innerHTML = `
    <div class="topbar"><h1>Compteur du site</h1></div>
    <div class="card" style="border-color:var(--gold);">
      <p style="font-size:13px; color:var(--text-muted);">Ces 3 chiffres s'affichent en direct tout en haut de ton site public. Mets à jour honnêtement, chaque mois, selon les résultats réels livrés à tes clients.</p>
    </div>
    <div class="card" style="margin-top:16px;">
      <div class="form-grid">
        <div class="field"><label>Heures de tâches répétitives éliminées ce mois-ci</label><input id="ct-hours" type="number"></div>
        <div class="field"><label>$ de CA généré par vos agents IA ce mois-ci</label><input id="ct-revenue" type="number"></div>
        <div class="field"><label>Erreurs humaines évitées grâce au CRM</label><input id="ct-errors" type="number"></div>
      </div>
      <button class="btn" id="ct-submit" style="width:auto; padding:11px 22px;">Mettre à jour</button>
      <p class="form-msg" id="ct-msg"></p>
    </div>`;

  const current = await aGet("/stats");
  if (current) {
    document.getElementById("ct-hours").value = current.hoursDestroyed || 0;
    document.getElementById("ct-revenue").value = current.revenueGenerated || 0;
    document.getElementById("ct-errors").value = current.errorsAvoided || 0;
  }

  document.getElementById("ct-submit").addEventListener("click", async () => {
    const msg = document.getElementById("ct-msg");
    const { ok } = await aPost("/stats", {
      hoursDestroyed: document.getElementById("ct-hours").value,
      revenueGenerated: document.getElementById("ct-revenue").value,
      errorsAvoided: document.getElementById("ct-errors").value,
    });
    msg.style.display = "block";
    msg.className = ok ? "form-msg ok" : "form-msg err";
    msg.textContent = ok ? "Compteur mis à jour — visible sur le site immédiatement." : "Erreur — réessaie.";
  });
}

const VIDEO_STATUS_LABEL = { submitted: "Soumise", in_review: "En révision", approved: "Approuvée", published: "Publiée", rejected: "Refusée" };
const VIDEO_STATUS_CLASS = { submitted: "", in_review: "pending", approved: "ok", published: "ok", rejected: "late" };

async function renderVideoQueue() {
  const el = document.getElementById("view-videos");
  el.innerHTML = `
    <div class="topbar"><h1>Vidéothèque — file d'attente</h1></div>
    <div class="card" style="border-color:var(--gold); margin-bottom:18px;">
      <p style="font-size:13px; color:var(--text-muted);">Les rushs envoyés par tes partenaires (monteurs, créateurs) arrivent ici. Rien n'est publié sur les réseaux sans que tu changes le statut toi-même en "Publiée".</p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Fichier</th><th>Partenaire</th><th>Client</th><th>Plateforme</th><th>Statut</th><th>Actions</th></tr></thead><tbody id="vq-rows"></tbody></table>
    </div>
    <div class="empty" id="vq-empty" style="display:none;">Aucune vidéo soumise pour l'instant.</div>`;

  const rows = await aGet("/videos");
  if (!rows || rows.length === 0) { document.getElementById("vq-empty").style.display = "block"; return; }

  document.getElementById("vq-rows").innerHTML = rows.map(v => `
    <tr>
      <td><a href="${API}/${ADMIN_PATH}/videos/${v.id}/file" target="_blank" style="color:var(--gold);">${v.originalName}</a></td>
      <td>${v.partnerName}</td><td>${v.client || "—"}</td><td>${v.platform}</td>
      <td><span class="badge ${VIDEO_STATUS_CLASS[v.status]}">${VIDEO_STATUS_LABEL[v.status]}</span></td>
      <td>
        <select data-video-status="${v.id}" style="padding:6px 8px; border-radius:6px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:12px;">
          <option value="">Changer le statut…</option>
          <option value="in_review">→ En révision</option>
          <option value="approved">→ Approuvée</option>
          <option value="published">→ Publiée</option>
          <option value="rejected">→ Refusée</option>
        </select>
      </td>
    </tr>
  `).join("");

  // Event delegation instead of inline onchange — inline handlers are blocked
  // by the Content-Security-Policy (script-src-attr 'none').
  document.getElementById("vq-rows").addEventListener("change", (e) => {
    const select = e.target.closest("[data-video-status]");
    if (select && select.value) setVideoStatus(Number(select.dataset.videoStatus), select.value);
  });
}

async function setVideoStatus(id, status) {
  if (!status) return;
  await aPost(`/videos/${id}/status`, { status });
  renderVideoQueue();
}

function renderSecurity() {
  const el = document.getElementById("view-security");
  el.innerHTML = `
    <div class="topbar"><h1>Sécurité</h1></div>
    <div class="card" style="max-width:420px;">
      <h3 style="margin-bottom:14px;">Changer mon mot de passe</h3>
      <div class="field" style="margin-bottom:14px;"><label>Mot de passe actuel</label><input id="sec-current" type="password"></div>
      <div class="field" style="margin-bottom:16px;"><label>Nouveau mot de passe (min. 8 caractères)</label><input id="sec-new" type="password"></div>
      <button class="btn" id="sec-submit" style="width:auto; padding:11px 22px;">Mettre à jour</button>
      <p class="form-msg" id="sec-msg"></p>
    </div>`;

  document.getElementById("sec-submit").addEventListener("click", async () => {
    const msg = document.getElementById("sec-msg");
    const res = await fetch(`${API}/${ADMIN_PATH}-auth/change-password`, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({
        currentPassword: document.getElementById("sec-current").value,
        newPassword: document.getElementById("sec-new").value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    msg.style.display = "block";
    if (res.ok) { msg.className = "form-msg ok"; msg.textContent = "Mot de passe mis à jour."; document.getElementById("sec-current").value = ""; document.getElementById("sec-new").value = ""; }
    else { msg.className = "form-msg err"; msg.textContent = data.message || "Mot de passe actuel incorrect."; }
  });
}

const APP_STATUS_LABEL = { en_attente: "En attente", approuve: "Approuvé", refuse: "Refusé" };
const APP_STATUS_CLASS = { en_attente: "pending", approuve: "ok", refuse: "late" };

async function renderCreatorApplications() {
  const el = document.getElementById("view-creators");
  el.innerHTML = `
    <div class="topbar"><h1>Candidatures Créateurs</h1></div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr>
        <th>Nom</th><th>Email</th><th>Niche</th><th>Abonnés</th><th>Réseaux</th><th>Statut</th><th></th>
      </tr></thead><tbody id="creator-app-rows"></tbody></table>
    </div>
    <div class="empty" id="creator-app-empty" style="display:none;">Aucune candidature pour l'instant.</div>`;

  const rows = await aGet("/creator-applications");
  if (!rows || rows.length === 0) { document.getElementById("creator-app-empty").style.display = "block"; return; }

  document.getElementById("creator-app-rows").innerHTML = rows.map(a => `
    <tr>
      <td>${a.firstName} ${a.lastName}</td>
      <td>${a.email}</td>
      <td>${a.niche}</td>
      <td>${a.followers.toLocaleString("en-US")}</td>
      <td>${a.instagram ? "IG: " + a.instagram : ""}${a.tiktok ? " / TT: " + a.tiktok : ""}</td>
      <td><span class="badge ${APP_STATUS_CLASS[a.status]}">${APP_STATUS_LABEL[a.status]}</span></td>
      <td>${a.status === "en_attente" ? `
        <button class="dl-btn" data-approve-creator="${a.id}">Approuver</button>
        <button class="dl-btn" style="margin-left:6px; color:var(--danger,#ff6161);" data-reject-creator="${a.id}">Refuser</button>
      ` : ""}</td>
    </tr>
  `).join("");
  // Event delegation instead of inline onclick — inline handlers are blocked
  // by the Content-Security-Policy (script-src-attr 'none').
  document.getElementById("creator-app-rows").addEventListener("click", (e) => {
    const approveBtn = e.target.closest("[data-approve-creator]");
    if (approveBtn) { approveCreator(Number(approveBtn.dataset.approveCreator)); return; }
    const rejectBtn = e.target.closest("[data-reject-creator]");
    if (rejectBtn) rejectCreator(Number(rejectBtn.dataset.rejectCreator));
  });
}

async function approveCreator(id) {
  const password = prompt("Mot de passe temporaire pour ce créateur (min. 8 caractères) :");
  if (!password || password.length < 8) { alert("Mot de passe trop court — annulé."); return; }
  const { ok, data } = await aPost(`/creator-applications/${id}/approve`, { password, commissionRate: 70 });
  if (ok) { alert("Créateur approuvé — il peut se connecter sur /partner/ avec l'email fourni et ce mot de passe."); renderCreatorApplications(); }
  else { alert(data.error === "email_taken" ? "Cet email est déjà utilisé par un autre partenaire." : "Erreur — réessaie."); }
}

async function rejectCreator(id) {
  if (!confirm("Confirmer le refus de cette candidature ?")) return;
  await aPost(`/creator-applications/${id}/reject`, {});
  renderCreatorApplications();
}

const MISSION_STATUS_LABEL = { assignee: "Assignée", livre: "Livrée", valide: "Validée", paye: "Payée" };
const MISSION_STATUS_CLASS = { assignee: "", livre: "pending", valide: "ok", paye: "ok" };

async function renderMissions() {
  const el = document.getElementById("view-missions");
  el.innerHTML = `
    <div class="topbar"><h1>Missions (UGC & Influence)</h1></div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Assigner une nouvelle mission</h3>
      <div class="form-grid">
        <div class="field"><label>Créateur</label><select id="ms-creator"></select></div>
        <div class="field"><label>Client</label><input id="ms-client"></div>
        <div class="field"><label>Type</label>
          <select id="ms-type">
            <option value="UGC">UGC (montant fixe)</option>
            <option value="Influence">Influence (% de campagne)</option>
          </select>
        </div>
        <div class="field"><label>Montant convenu ($)</label><input id="ms-amount" type="number" min="0"></div>
      </div>
      <div class="field" style="margin-bottom:16px;"><label>Description</label><input id="ms-desc" placeholder="ex: Vidéo UGC produit X pour Boutique Lakay"></div>
      <button class="btn" id="ms-submit" style="width:auto; padding:11px 22px;">Créer la mission</button>
      <p class="form-msg" id="ms-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Créateur</th><th>Client</th><th>Type</th><th>Montant</th><th>Statut</th><th></th></tr></thead><tbody id="ms-rows"></tbody></table>
    </div>`;

  const partners = await aGet("/partners");
  const creators = (partners || []).filter(p => p.role === "Créateur / Influenceur" || p.commissionCount !== undefined);
  const sel = document.getElementById("ms-creator");
  sel.innerHTML = (partners || []).map(p => `<option value="${p.id}">${p.name}</option>`).join("");

  document.getElementById("ms-submit").addEventListener("click", async () => {
    const msg = document.getElementById("ms-msg");
    const { ok, data } = await aPost("/missions", {
      creatorId: sel.value,
      client: document.getElementById("ms-client").value,
      type: document.getElementById("ms-type").value,
      description: document.getElementById("ms-desc").value,
      agreedAmount: document.getElementById("ms-amount").value,
    });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Mission créée."; renderMissions(); }
    else { msg.className = "form-msg err"; msg.textContent = "Erreur — vérifie les champs."; }
  });

  const rows = await aGet("/missions");
  if (rows) {
    document.getElementById("ms-rows").innerHTML = rows.map(m => `
      <tr>
        <td>${m.creatorName}</td><td>${m.client}</td><td>${m.type}</td><td>$${m.agreedAmount}</td>
        <td><span class="badge ${MISSION_STATUS_CLASS[m.status]}">${MISSION_STATUS_LABEL[m.status]}</span></td>
        <td>
          ${m.status === "assignee" ? `<button class="dl-btn" data-set-mission-status="${m.id}" data-status="livre">Marquer livrée</button>` : ""}
          ${m.status === "livre" ? `<button class="dl-btn" data-set-mission-status="${m.id}" data-status="valide">Valider (+10 pts)</button>` : ""}
          ${m.status === "valide" ? `<button class="dl-btn" data-set-mission-status="${m.id}" data-status="paye">Marquer payée</button>` : ""}
        </td>
      </tr>
    `).join("");
    // Event delegation instead of inline onclick — inline handlers are blocked
    // by the Content-Security-Policy (script-src-attr 'none').
    document.getElementById("ms-rows").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-set-mission-status]");
      if (btn) setMissionStatus(Number(btn.dataset.setMissionStatus), btn.dataset.status);
    });
  }
}

async function setMissionStatus(id, status) {
  await aPost(`/missions/${id}/status`, { status });
  renderMissions();
}

document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("login-form")) initAdminLogin();
  else if (document.getElementById("admin-shell")) initAdminDashboard();
});


