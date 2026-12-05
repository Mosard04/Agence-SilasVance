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
  return aSend("POST", path, body);
}
async function aPatch(path, body) {
  return aSend("PATCH", path, body);
}
async function aDelete(path) {
  return aSend("DELETE", path);
}
// Upload multipart (FormData) — jamais de Content-Type manuel, le navigateur
// doit poser lui-même la frontière multipart/form-data.
async function aUpload(path, formData) {
  const res = await fetch(`${API}/${ADMIN_PATH}${path}`, { method: "POST", credentials: "include", body: formData });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}
// Hub Créateurs — API admin dédiée (voir routes/hubAdmin.js), montée sous un
// préfixe différent (/api/{ADMIN_PATH}-hub) mais protégée par la MÊME session
// admin (même cookie, même middleware requireAdminAuth).
async function hGet(path) {
  const res = await fetch(`${API}/${ADMIN_PATH}-hub${path}`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function hPost(path, body) {
  const res = await fetch(`${API}/${ADMIN_PATH}-hub${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}
async function aSend(method, path, body) {
  const res = await fetch(`${API}/${ADMIN_PATH}${path}`, {
    method, headers: { "Content-Type": "application/json" }, credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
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
  else if (view === "quotes") renderQuotes();
  else if (view === "audits") renderAudits();
  else if (view === "agencies") renderAgencies();
  else if (view === "clients") renderClients();
  else if (view === "documents") renderDocuments();
  else if (view === "churn-risk") renderChurnRisk();
  else if (view === "b2b-prospecting") renderB2bProspecting();
  else if (view === "partners") renderPartners();
  else if (view === "freelancers") renderFreelancers();
  else if (view === "alliances") renderAlliances();
  else if (view === "ai-influencers") renderAiInfluencers();
  else if (view === "commissions") renderCommissions();
  else if (view === "invoices") renderInvoicesLedger();
  else if (view === "subscriptions") renderSubscriptions();
  else if (view === "creators") renderCreatorApplications();
  else if (view === "missions") renderMissions();
  else if (view === "hub-creators") renderHubCreators();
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
  else if (view === "case-studies") renderCaseStudies();
  else if (view === "candidates") renderCandidates();
  else if (view === "blog") renderBlog();
  else if (view === "lead-magnets") renderLeadMagnets();
  else if (view === "whatsapp") renderWhatsapp();
  else if (view === "gbp") renderGbp();
  else if (view === "donations") renderDonationPages();
  else if (view === "page-variants") renderPageVariants();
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

// Bibliothèque d'études de cas (cahier des charges, section 5 : "documenter
// chaque campagne réussie... pour en faire une étude de cas servant à démarcher
// d'autres industries"). Une fois publiée, le texte est injecté dans la même
// base RAG que l'onglet "Base de connaissances" ci-dessus — visible à l'agent
// Neuro-Closer public en conversation avec un prospect.
async function renderCaseStudies() {
  const el = document.getElementById("view-case-studies");
  el.innerHTML = `
    <div class="topbar"><h1>Études de cas</h1></div>
    <p class="meta" style="margin-bottom:18px;">Documente une campagne réussie pour pouvoir démarcher d'autres secteurs avec une preuve concrète. Une fois "Publiée", l'étude est injectée dans la base de connaissances RAG — l'agent Neuro-Closer peut la citer face à un prospect du même secteur.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;" id="cs-form-title">Ajouter une étude de cas</h3>
      <input type="hidden" id="cs-edit-id">
      <div class="form-grid">
        <div class="field"><label>Titre</label><input id="cs-title" placeholder="ex: +40% de réponses clients pour une banque locale"></div>
        <div class="field"><label>Secteur</label><input id="cs-sector" placeholder="ex: banque, tourisme, ONG..."></div>
        <div class="field"><label>Client concerné (optionnel)</label><select id="cs-client"><option value="">— Aucun / anonymisé —</option></select></div>
        <div class="field span-2"><label>Défi initial</label><textarea id="cs-challenge" placeholder="Quel problème le client avait-il avant l'intervention ?"></textarea></div>
        <div class="field span-2"><label>Solution mise en place</label><textarea id="cs-solution" placeholder="Qu'a fait l'agence concrètement ?"></textarea></div>
        <div class="field span-2"><label>Résultats</label><textarea id="cs-results" placeholder="Chiffres réels seulement — jamais inventés."></textarea></div>
      </div>
      <button class="btn" id="cs-submit" style="width:auto; padding:11px 22px;">Ajouter</button>
      <button class="dl-btn" id="cs-cancel-edit" style="margin-left:8px; display:none;">Annuler la modification</button>
      <p class="form-msg" id="cs-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Titre</th><th>Secteur</th><th>Client</th><th>Statut</th><th></th></tr></thead><tbody id="cs-rows"></tbody></table>
    </div>
    <div class="empty" id="cs-empty" style="display:none;">Aucune étude de cas pour l'instant.</div>
  `;

  const clients = await aGet("/clients");
  document.getElementById("cs-client").innerHTML += (clients || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  function resetForm() {
    document.getElementById("cs-edit-id").value = "";
    ["cs-title", "cs-sector", "cs-challenge", "cs-solution", "cs-results"].forEach(id => document.getElementById(id).value = "");
    document.getElementById("cs-client").value = "";
    document.getElementById("cs-form-title").textContent = "Ajouter une étude de cas";
    document.getElementById("cs-submit").textContent = "Ajouter";
    document.getElementById("cs-cancel-edit").style.display = "none";
  }

  document.getElementById("cs-cancel-edit").addEventListener("click", resetForm);

  document.getElementById("cs-submit").addEventListener("click", async () => {
    const msg = document.getElementById("cs-msg");
    const editId = document.getElementById("cs-edit-id").value;
    const payload = {
      title: document.getElementById("cs-title").value,
      sector: document.getElementById("cs-sector").value,
      clientId: document.getElementById("cs-client").value || null,
      challenge: document.getElementById("cs-challenge").value,
      solution: document.getElementById("cs-solution").value,
      results: document.getElementById("cs-results").value,
    };
    const { ok, data } = editId ? await aPatch(`/case-studies/${editId}`, payload) : await aPost("/case-studies", payload);
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = editId ? "Étude de cas mise à jour." : "Étude de cas ajoutée (brouillon — publie-la depuis le tableau pour qu'elle devienne citable).";
      resetForm();
      loadCaseStudyRows();
    } else {
      msg.className = "form-msg err"; msg.textContent = data.error === "missing_fields" ? "Tous les champs (sauf client) sont requis." : "Erreur — vérifie les champs.";
    }
  });

  await loadCaseStudyRows();

  // Délégation d'événements posée UNE fois (survit aux rafraîchissements de
  // loadCaseStudyRows) : onclick="..." est bloqué par la CSP (script-src-attr 'none').
  document.getElementById("cs-rows").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-cs-edit]");
    const publishBtn = e.target.closest("[data-cs-publish]");
    const deleteBtn = e.target.closest("[data-cs-delete]");
    if (editBtn) {
      const cs = caseStudyCache.find(c => c.id === Number(editBtn.dataset.csEdit));
      if (!cs) return;
      document.getElementById("cs-edit-id").value = cs.id;
      document.getElementById("cs-title").value = cs.title;
      document.getElementById("cs-sector").value = cs.sector;
      document.getElementById("cs-client").value = cs.clientId || "";
      document.getElementById("cs-challenge").value = cs.challenge;
      document.getElementById("cs-solution").value = cs.solution;
      document.getElementById("cs-results").value = cs.results;
      document.getElementById("cs-form-title").textContent = `Modifier : ${cs.title}`;
      document.getElementById("cs-submit").textContent = "Enregistrer";
      document.getElementById("cs-cancel-edit").style.display = "inline-block";
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (publishBtn) {
      const nowPublished = publishBtn.dataset.csPublish === "true";
      const { ok, data } = await aPost(`/case-studies/${publishBtn.dataset.csId}/publish`, { published: !nowPublished });
      if (ok) loadCaseStudyRows();
      else alert(data.error === "rag_not_configured" ? "VOYAGE_API_KEY n'est pas configurée (voir server/.env.example) — impossible de publier pour l'instant." : `Erreur : ${data.error || "réessaie."}`);
    } else if (deleteBtn) {
      if (!confirm("Supprimer définitivement cette étude de cas ?")) return;
      await aDelete(`/case-studies/${deleteBtn.dataset.csDelete}`);
      loadCaseStudyRows();
    }
  });
}

let caseStudyCache = [];
async function loadCaseStudyRows() {
  caseStudyCache = (await aGet("/case-studies")) || [];
  const emptyEl = document.getElementById("cs-empty");
  if (caseStudyCache.length === 0) { emptyEl.style.display = "block"; document.getElementById("cs-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("cs-rows").innerHTML = caseStudyCache.map(cs => `
    <tr>
      <td>${esc(cs.title)}</td>
      <td>${esc(cs.sector)}</td>
      <td>${cs.clientName ? esc(cs.clientName) : "—"}</td>
      <td><span class="badge ${cs.published ? "ok" : ""}">${cs.published ? "Publiée" : "Brouillon"}</span></td>
      <td style="white-space:nowrap;">
        <button class="dl-btn" data-cs-edit="${cs.id}">Modifier</button>
        <button class="dl-btn" style="margin-left:6px;" data-cs-publish="${cs.published}" data-cs-id="${cs.id}">${cs.published ? "Dépublier" : "Publier"}</button>
        <button class="dl-btn" style="margin-left:6px;" data-cs-delete="${cs.id}">Supprimer</button>
      </td>
    </tr>
  `).join("");
}

// Candidats — pôle Recrutement (M5-M7, voir config/pricingModels.js). Scoring
// MANUEL sur une grille de critères : M6 exige > 80/100 avant de facturer un
// "profil vérifié" — pas d'automatisation IA du scoring aujourd'hui (voir
// TODO_ECOSYSTEM.md).
const CANDIDATE_STATUS_LABEL = { new: "Nouveau", screening: "En évaluation", qualified: "Qualifié", rejected: "Rejeté", placed: "Placé" };

async function renderCandidates() {
  const el = document.getElementById("view-candidates");
  el.innerHTML = `
    <div class="topbar"><h1>Candidats — Pôle Recrutement</h1></div>
    <p class="meta" style="margin-bottom:18px;">Suivi manuel des candidats pour M5 (campagne au forfait), M6 (coût par candidat qualifié, score > 80/100 requis) et M7 (recrutement à la commission).</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Ajouter un candidat</h3>
      <div class="form-grid">
        <div class="field"><label>Modèle</label><select id="cand-model">
          <option value="M5">M5 — Campagne au forfait</option>
          <option value="M6">M6 — Coût par candidat qualifié</option>
          <option value="M7">M7 — Recrutement à la commission</option>
        </select></div>
        <div class="field"><label>Client (optionnel)</label><select id="cand-client"><option value="">— Aucun —</option></select></div>
        <div class="field"><label>Nom</label><input id="cand-name" placeholder="Nom du candidat"></div>
        <div class="field"><label>E-mail</label><input id="cand-email" placeholder="email@exemple.com"></div>
        <div class="field"><label>Téléphone</label><input id="cand-phone"></div>
        <div class="field"><label>Poste visé</label><input id="cand-position" placeholder="ex: Chauffeur CDL"></div>
      </div>
      <button class="btn" id="cand-submit" style="width:auto; padding:11px 22px;">Ajouter</button>
      <p class="form-msg" id="cand-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Nom</th><th>Modèle</th><th>Poste</th><th>Score</th><th>Statut</th><th></th></tr></thead><tbody id="cand-rows"></tbody></table>
    </div>
    <div class="empty" id="cand-empty" style="display:none;">Aucun candidat pour l'instant.</div>
  `;

  const clients = await aGet("/clients");
  document.getElementById("cand-client").innerHTML += (clients || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  document.getElementById("cand-submit").addEventListener("click", async () => {
    const msg = document.getElementById("cand-msg");
    const payload = {
      modelKey: document.getElementById("cand-model").value,
      clientId: document.getElementById("cand-client").value || null,
      name: document.getElementById("cand-name").value,
      email: document.getElementById("cand-email").value,
      phone: document.getElementById("cand-phone").value,
      positionTitle: document.getElementById("cand-position").value,
    };
    const { ok, data } = await aPost("/candidates", payload);
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Candidat ajouté.";
      ["cand-name", "cand-email", "cand-phone", "cand-position"].forEach(id => document.getElementById(id).value = "");
      loadCandidateRows();
    } else {
      msg.className = "form-msg err"; msg.textContent = data.error === "missing_fields" ? "Modèle, nom et e-mail sont requis." : "Erreur — vérifie les champs.";
    }
  });

  await loadCandidateRows();

  document.getElementById("cand-rows").addEventListener("click", async (e) => {
    const scoreBtn = e.target.closest("[data-cand-score]");
    const statusSelect = e.target.closest("[data-cand-status]");
    const deleteBtn = e.target.closest("[data-cand-delete]");
    if (scoreBtn) {
      const current = candidateCache.find(c => c.id === Number(scoreBtn.dataset.candScore));
      const input = prompt("Score (0-100) — grille de critères évaluée manuellement :", current && current.score != null ? current.score : "");
      if (input === null) return;
      const score = Number(input);
      if (!Number.isInteger(score) || score < 0 || score > 100) return alert("Le score doit être un entier entre 0 et 100.");
      await aPatch(`/candidates/${scoreBtn.dataset.candScore}`, { score });
      loadCandidateRows();
    } else if (deleteBtn) {
      if (!confirm("Supprimer définitivement ce candidat ?")) return;
      await aDelete(`/candidates/${deleteBtn.dataset.candDelete}`);
      loadCandidateRows();
    }
  });
  document.getElementById("cand-rows").addEventListener("change", async (e) => {
    const statusSelect = e.target.closest("[data-cand-status]");
    if (statusSelect) await aPatch(`/candidates/${statusSelect.dataset.candStatus}`, { status: statusSelect.value });
  });
}

let candidateCache = [];
async function loadCandidateRows() {
  candidateCache = (await aGet("/candidates")) || [];
  const emptyEl = document.getElementById("cand-empty");
  if (candidateCache.length === 0) { emptyEl.style.display = "block"; document.getElementById("cand-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("cand-rows").innerHTML = candidateCache.map(c => `
    <tr>
      <td>${esc(c.name)}${c.clientName ? `<br><span class="meta">${esc(c.clientName)}</span>` : ""}</td>
      <td>${esc(c.modelKey)}</td>
      <td>${esc(c.positionTitle || "—")}</td>
      <td>
        <span class="badge ${c.score != null && c.score > 80 ? "ok" : ""}">${c.score != null ? c.score + "/100" : "Non noté"}</span>
        <button class="dl-btn" style="margin-left:6px;" data-cand-score="${c.id}">Noter</button>
      </td>
      <td><select data-cand-status="${c.id}">
        ${Object.entries(CANDIDATE_STATUS_LABEL).map(([k, label]) => `<option value="${k}" ${k === c.status ? "selected" : ""}>${label}</option>`).join("")}
      </select></td>
      <td><button class="dl-btn" data-cand-delete="${c.id}">Supprimer</button></td>
    </tr>
  `).join("");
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

const QUOTE_STATUS_LABEL = { new: 'Nouveau', contacted: 'Contacté', converted: 'Converti', declined: 'Décliné' };
const QUOTE_DEPT_LABEL = { marketing: 'Marketing', automation: 'Automatisation IA & CRM', dev: 'Développement' };

async function renderQuotes() {
  const el = document.getElementById("view-quotes");
  el.innerHTML = `<div class="topbar"><h1>Devis (configurateur public)</h1></div><p class="meta" style="margin-bottom:14px;">Chaque ligne vient du configurateur de devis sur le site (site/devis.html) — le prix affiché est celui calculé par le serveur, jamais celui envoyé par le navigateur.</p><div class="card" style="padding:0; overflow:hidden;"><table><thead><tr><th>Date</th><th>Nom</th><th>Email</th><th>Département</th><th>Forfait</th><th>Options</th><th>Estimation</th><th>Statut</th></tr></thead><tbody id="quotes-rows"></tbody></table></div><div class="empty" id="quotes-empty" style="display:none;">Aucun devis pour l'instant.</div>`;
  const rows = await aGet("/quotes");
  if (!rows || rows.length === 0) { document.getElementById("quotes-empty").style.display = "block"; return; }
  document.getElementById("quotes-rows").innerHTML = rows.map(q => {
    const addons = Array.isArray(q.addon_keys) ? q.addon_keys : JSON.parse(q.addon_keys || "[]");
    const period = q.billing_period === "monthly" ? "/mois" : " (projet unique)";
    return `
    <tr>
      <td>${new Date(q.created_at).toLocaleDateString("fr-FR")}</td>
      <td>${esc(q.name)}${q.company ? ` <span class="meta">(${esc(q.company)})</span>` : ""}</td>
      <td>${esc(q.email)}${q.phone ? ` <span class="meta">· ${esc(q.phone)}</span>` : ""}</td>
      <td>${QUOTE_DEPT_LABEL[q.department] || q.department}</td>
      <td>${esc(q.tier_key)}</td>
      <td>${addons.length ? addons.map(esc).join(", ") : "—"}</td>
      <td>$${Number(q.estimated_min_usd).toFixed(0)}–$${Number(q.estimated_max_usd).toFixed(0)}${period}</td>
      <td>
        <select data-quote-status="${q.id}" style="background:var(--surface-2); color:var(--text); border:1px solid var(--line); border-radius:6px; padding:4px 8px; font-size:12.5px;">
          ${Object.entries(QUOTE_STATUS_LABEL).map(([k, l]) => `<option value="${k}" ${q.status === k ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </td>
    </tr>
  `; }).join("");

  document.getElementById("quotes-rows").addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-quote-status]");
    if (!sel) return;
    await aPost(`/quotes/${sel.dataset.quoteStatus}/status`, { status: sel.value });
  });
}

// Blog/SEO (voir migrations/036_blog.sql, routes/blog.js, server.js GET /blog/:slug
// pour le rendu public). Un seul formulaire sert à la fois à créer et à éditer :
// cliquer "Modifier" sur une ligne le pré-remplit et bascule editingId.
let blogEditingId = null;

async function renderBlog() {
  const el = document.getElementById("view-blog");
  el.innerHTML = `
    <div class="topbar"><h1>Blog (SEO)</h1></div>
    <p class="meta" style="margin-bottom:18px;">Chaque article publié est rendu en HTML côté serveur avec de vraies balises meta (titre, description, Open Graph) — indexable même par un robot qui n'exécute pas JavaScript.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;" id="blog-form-title">Nouvel article</h3>
      <div class="form-grid">
        <div class="field span-2"><label>Titre</label><input id="bl-title"></div>
        <div class="field"><label>Slug (optionnel — généré depuis le titre sinon)</label><input id="bl-slug" placeholder="mon-article"></div>
        <div class="field"><label>Statut</label><select id="bl-status"><option value="draft">Brouillon</option><option value="published">Publié</option></select></div>
        <div class="field span-2"><label>Extrait (liste des articles)</label><input id="bl-excerpt" maxlength="300"></div>
        <div class="field"><label>Image de couverture (URL, optionnel)</label><input id="bl-cover"></div>
        <div class="field"><label>Auteur</label><input id="bl-author" placeholder="Zile Group"></div>
        <div class="field"><label>Meta titre SEO (optionnel)</label><input id="bl-meta-title" maxlength="200"></div>
        <div class="field"><label>Meta description SEO (optionnel)</label><input id="bl-meta-desc" maxlength="300"></div>
        <div class="field span-2"><label>Contenu (HTML)</label><textarea id="bl-body" rows="10" placeholder="&lt;p&gt;Premier paragraphe...&lt;/p&gt;&lt;h2&gt;Sous-titre&lt;/h2&gt;&lt;p&gt;...&lt;/p&gt;"></textarea></div>
      </div>
      <button class="btn" id="bl-submit" style="width:auto; padding:11px 22px;">Publier / enregistrer</button>
      <button class="dl-btn" id="bl-cancel-edit" style="margin-left:8px; display:none;">Annuler l'édition</button>
      <p class="form-msg" id="bl-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Titre</th><th>Statut</th><th>Publié le</th><th>Action</th></tr></thead><tbody id="bl-rows"></tbody></table>
    </div>
    <div class="empty" id="bl-empty" style="display:none;">Aucun article pour l'instant.</div>
  `;

  function resetForm() {
    blogEditingId = null;
    document.getElementById("blog-form-title").textContent = "Nouvel article";
    ["title", "slug", "excerpt", "cover", "author", "meta-title", "meta-desc", "body"].forEach(f => document.getElementById(`bl-${f}`).value = "");
    document.getElementById("bl-status").value = "draft";
    document.getElementById("bl-cancel-edit").style.display = "none";
  }

  async function loadRows() {
    const rows = await aGet("/blog-posts");
    const empty = document.getElementById("bl-empty");
    empty.style.display = rows && rows.length ? "none" : "block";
    document.getElementById("bl-rows").innerHTML = (rows || []).map(p => `
      <tr>
        <td>${esc(p.title)}${p.status === "published" ? ` <a href="/blog/${esc(p.slug)}" target="_blank" class="meta">(voir)</a>` : ""}</td>
        <td><span class="badge ${p.status === "published" ? "ok" : "pending"}">${p.status === "published" ? "Publié" : "Brouillon"}</span></td>
        <td>${p.published_at ? new Date(p.published_at).toLocaleDateString("fr-FR") : "—"}</td>
        <td style="white-space:nowrap;">
          <button class="dl-btn" data-edit-post='${JSON.stringify(p).replace(/'/g, "&#39;")}'>Modifier</button>
          <button class="dl-btn" style="margin-left:4px;" data-delete-post="${p.id}">Supprimer</button>
        </td>
      </tr>
    `).join("");
  }

  await loadRows();

  document.getElementById("bl-submit").addEventListener("click", async () => {
    const msg = document.getElementById("bl-msg");
    const payload = {
      title: document.getElementById("bl-title").value,
      slug: document.getElementById("bl-slug").value,
      excerpt: document.getElementById("bl-excerpt").value,
      coverImageUrl: document.getElementById("bl-cover").value,
      author: document.getElementById("bl-author").value,
      metaTitle: document.getElementById("bl-meta-title").value,
      metaDescription: document.getElementById("bl-meta-desc").value,
      bodyHtml: document.getElementById("bl-body").value,
      status: document.getElementById("bl-status").value,
    };
    const { ok, data } = blogEditingId ? await aPost(`/blog-posts/${blogEditingId}`, payload) : await aPost("/blog-posts", payload);
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = blogEditingId ? "Article mis à jour." : "Article créé.";
      resetForm();
      loadRows();
    } else {
      msg.className = "form-msg err"; msg.textContent = data.error === "missing_fields" ? "Titre et contenu requis." : "Erreur — vérifie les champs.";
    }
  });

  document.getElementById("bl-cancel-edit").addEventListener("click", resetForm);

  document.getElementById("bl-rows").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit-post]");
    if (editBtn) {
      const p = JSON.parse(editBtn.dataset.editPost);
      blogEditingId = p.id;
      document.getElementById("blog-form-title").textContent = `Modifier : ${p.title}`;
      document.getElementById("bl-title").value = p.title;
      document.getElementById("bl-slug").value = p.slug;
      document.getElementById("bl-excerpt").value = p.excerpt || "";
      document.getElementById("bl-cover").value = p.cover_image_url || "";
      document.getElementById("bl-author").value = p.author || "";
      document.getElementById("bl-meta-title").value = p.meta_title || "";
      document.getElementById("bl-meta-desc").value = p.meta_description || "";
      document.getElementById("bl-body").value = p.body_html || "";
      document.getElementById("bl-status").value = p.status;
      document.getElementById("bl-cancel-edit").style.display = "inline-block";
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const delBtn = e.target.closest("[data-delete-post]");
    if (delBtn) {
      if (!confirm("Supprimer définitivement cet article ?")) return;
      await aDelete(`/blog-posts/${delBtn.dataset.deletePost}`);
      loadRows();
    }
  });
}

const LEAD_MAGNET_TYPE_LABEL = { ebook: "Ebook", guide: "Guide", checklist: "Checklist", template: "Modèle" };

// Lead magnets (voir migrations/037_lead_magnets.sql, routes/leadMagnets.js
// pour le côté public) — un PDF réellement verrouillé derrière une capture
// d'e-mail, jamais un simple lien public.
async function renderLeadMagnets() {
  const el = document.getElementById("view-lead-magnets");
  el.innerHTML = `
    <div class="topbar"><h1>Ressources (lead magnets)</h1></div>
    <p class="meta" style="margin-bottom:18px;">Chaque téléchargement est verrouillé derrière une capture d'e-mail — les coordonnées récoltées sont visibles ci-dessous, par ressource.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Nouvelle ressource (PDF, 25 Mo max)</h3>
      <div class="form-grid">
        <div class="field span-2"><label>Titre</label><input id="lm-title"></div>
        <div class="field"><label>Type</label><select id="lm-type"><option value="ebook">Ebook</option><option value="guide">Guide</option><option value="checklist">Checklist</option><option value="template">Modèle</option></select></div>
        <div class="field"><label>Statut</label><select id="lm-status"><option value="draft">Brouillon</option><option value="published">Publié</option></select></div>
        <div class="field span-2"><label>Description</label><input id="lm-description" maxlength="500"></div>
        <div class="field span-2"><label>Fichier PDF</label><input id="lm-file" type="file" accept=".pdf"></div>
      </div>
      <button class="btn" id="lm-submit" style="width:auto; padding:11px 22px;">Créer</button>
      <p class="form-msg" id="lm-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Titre</th><th>Type</th><th>Statut</th><th>Téléchargements</th><th>Action</th></tr></thead><tbody id="lm-rows"></tbody></table>
    </div>
    <div class="empty" id="lm-empty" style="display:none;">Aucune ressource pour l'instant.</div>
  `;

  async function loadRows() {
    const rows = await aGet("/lead-magnets");
    document.getElementById("lm-empty").style.display = rows && rows.length ? "none" : "block";
    document.getElementById("lm-rows").innerHTML = (rows || []).map(m => `
      <tr>
        <td>${esc(m.title)}</td>
        <td>${LEAD_MAGNET_TYPE_LABEL[m.type] || m.type}</td>
        <td><span class="badge ${m.status === "published" ? "ok" : "pending"}">${m.status === "published" ? "Publié" : "Brouillon"}</span></td>
        <td><span class="badge pending" style="cursor:pointer;" data-toggle-leads="${m.id}">${m.downloadCount} ▾</span></td>
        <td style="white-space:nowrap;">
          <button class="dl-btn" data-toggle-status="${m.id}" data-status="${m.status === "published" ? "draft" : "published"}">${m.status === "published" ? "Repasser en brouillon" : "Publier"}</button>
          <button class="dl-btn" style="margin-left:4px;" data-delete-magnet="${m.id}">Supprimer</button>
        </td>
      </tr>
      <tr id="lm-leads-${m.id}" style="display:none;"><td colspan="5" style="background:var(--surface-2);" id="lm-leads-body-${m.id}"></td></tr>
    `).join("");
  }

  await loadRows();

  document.getElementById("lm-submit").addEventListener("click", async () => {
    const msg = document.getElementById("lm-msg");
    const fileInput = document.getElementById("lm-file");
    msg.style.display = "none";
    if (!fileInput.files[0]) { msg.style.display = "block"; msg.className = "form-msg err"; msg.textContent = "Choisis un fichier PDF."; return; }

    const fd = new FormData();
    fd.append("title", document.getElementById("lm-title").value);
    fd.append("type", document.getElementById("lm-type").value);
    fd.append("status", document.getElementById("lm-status").value);
    fd.append("description", document.getElementById("lm-description").value);
    fd.append("file", fileInput.files[0]);

    const { ok, data } = await aUpload("/lead-magnets", fd);
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Ressource créée.";
      document.getElementById("lm-title").value = ""; document.getElementById("lm-description").value = ""; fileInput.value = "";
      loadRows();
    } else {
      msg.className = "form-msg err"; msg.textContent = data.message || "Erreur — vérifie les champs.";
    }
  });

  document.getElementById("lm-rows").addEventListener("click", async (e) => {
    const toggleBtn = e.target.closest("[data-toggle-status]");
    if (toggleBtn) {
      await aPost(`/lead-magnets/${toggleBtn.dataset.toggleStatus}/status`, { status: toggleBtn.dataset.status });
      loadRows();
      return;
    }
    const delBtn = e.target.closest("[data-delete-magnet]");
    if (delBtn) {
      if (!confirm("Supprimer définitivement cette ressource ?")) return;
      await aDelete(`/lead-magnets/${delBtn.dataset.deleteMagnet}`);
      loadRows();
      return;
    }
    const leadsBtn = e.target.closest("[data-toggle-leads]");
    if (leadsBtn) {
      const id = leadsBtn.dataset.toggleLeads;
      const row = document.getElementById(`lm-leads-${id}`);
      if (row.style.display === "none") {
        const leads = await aGet(`/lead-magnets/${id}/downloads`);
        document.getElementById(`lm-leads-body-${id}`).innerHTML = (leads || []).length
          ? leads.map(l => `<div style="padding:6px 0; border-bottom:1px solid var(--line);">${esc(l.name)} — ${esc(l.email)}${l.company ? ` (${esc(l.company)})` : ""} <span class="meta">${new Date(l.created_at).toLocaleDateString("fr-FR")}${l.downloaded_at ? "" : " — pas encore téléchargé"}</span></div>`).join("")
          : `<div style="padding:6px 0; color:var(--text-muted);">Aucune capture pour l'instant.</div>`;
        row.style.display = "table-row";
      } else {
        row.style.display = "none";
      }
    }
  });
}

// WhatsApp Business (voir migrations/038_whatsapp.sql, lib/whatsapp.js,
// server.js GET/POST /api/webhooks/whatsapp). Le webhook est entièrement codé
// et actif dès que les clés sont enregistrées ici — aucune étape manuelle
// supplémentaire côté serveur, seulement coller l'URL dans le tableau de bord
// développeur Meta (voir message d'aide dans la carte ci-dessous).
async function renderWhatsapp() {
  const el = document.getElementById("view-whatsapp");
  el.innerHTML = `
    <div class="topbar"><h1>WhatsApp Business</h1></div>
    <div class="card">
      <h3 style="margin-bottom:6px;">Connexion à l'API WhatsApp Business (Meta)</h3>
      <p class="meta" style="margin-bottom:14px;">Crée une app Meta Business, génère un token d'accès + l'identifiant du numéro (phone_number_id), puis colle l'URL <code>https://ton-domaine.com/api/webhooks/whatsapp</code> dans le tableau de bord développeur Meta avec le "Verify Token" choisi ci-dessous.</p>
      <div id="wa-status" style="margin-bottom:14px;"></div>
      <div class="form-grid">
        <div class="field span-2"><label>Token d'accès</label><input id="wa-token" type="password"></div>
        <div class="field"><label>Phone Number ID</label><input id="wa-phone-id"></div>
        <div class="field"><label>Verify Token (à choisir, collé aussi dans Meta)</label><input id="wa-verify-token"></div>
        <div class="field span-2"><label>App Secret (pour vérifier la signature des webhooks)</label><input id="wa-app-secret" type="password"></div>
      </div>
      <button class="btn" id="wa-settings-submit" style="width:auto; padding:11px 22px;">Enregistrer</button>
      <p class="form-msg" id="wa-settings-msg"></p>
    </div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Envoyer un message de test</h3>
      <div class="form-grid">
        <div class="field"><label>Numéro (format international, sans +)</label><input id="wa-test-to" placeholder="50912345678"></div>
        <div class="field span-2"><label>Message</label><input id="wa-test-body" placeholder="Bonjour, ceci est un test."></div>
      </div>
      <button class="dl-btn" id="wa-test-submit">Envoyer</button>
      <p class="form-msg" id="wa-test-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Sens</th><th>De</th><th>Vers</th><th>Message</th><th>Date</th></tr></thead><tbody id="wa-rows"></tbody></table>
    </div>
    <div class="empty" id="wa-empty" style="display:none;">Aucun message pour l'instant.</div>
  `;

  async function loadStatus() {
    const s = await aGet("/whatsapp-settings");
    if (!s) return;
    document.getElementById("wa-status").innerHTML =
      `<span class="badge ${s.configured ? "ok" : ""}" style="margin-right:8px;">Envoi : ${s.configured ? "Configuré" : "Non configuré"}</span>` +
      `<span class="badge ${s.webhookConfigured ? "ok" : ""}">Webhook entrant : ${s.webhookConfigured ? "Configuré" : "Non configuré"}</span>`;
  }
  await loadStatus();

  async function loadMessages() {
    const rows = await aGet("/whatsapp-messages");
    document.getElementById("wa-empty").style.display = rows && rows.length ? "none" : "block";
    document.getElementById("wa-rows").innerHTML = (rows || []).map(m => `
      <tr>
        <td><span class="badge ${m.direction === "inbound" ? "ok" : "pending"}">${m.direction === "inbound" ? "Reçu" : "Envoyé"}</span></td>
        <td>${esc(m.from_number)}</td>
        <td>${esc(m.to_number)}</td>
        <td style="max-width:320px;">${esc(m.body)}</td>
        <td>${new Date(m.created_at).toLocaleString("fr-FR")}</td>
      </tr>
    `).join("");
  }
  await loadMessages();

  document.getElementById("wa-settings-submit").addEventListener("click", async () => {
    const msg = document.getElementById("wa-settings-msg");
    const { ok, data } = await aPost("/whatsapp-settings", {
      accessToken: document.getElementById("wa-token").value,
      phoneNumberId: document.getElementById("wa-phone-id").value,
      verifyToken: document.getElementById("wa-verify-token").value,
      appSecret: document.getElementById("wa-app-secret").value,
    });
    msg.style.display = "block";
    msg.className = "form-msg " + (ok ? "ok" : "err");
    msg.textContent = ok ? "Enregistré." : (data.error === "missing_fields" ? "Token et Phone Number ID requis." : "Erreur.");
    if (ok) {
      ["token", "phone-id", "verify-token", "app-secret"].forEach(f => document.getElementById(`wa-${f}`).value = "");
      loadStatus();
    }
  });

  document.getElementById("wa-test-submit").addEventListener("click", async () => {
    const msg = document.getElementById("wa-test-msg");
    const { ok, data } = await aPost("/whatsapp-settings/test-message", {
      to: document.getElementById("wa-test-to").value,
      body: document.getElementById("wa-test-body").value,
    });
    msg.style.display = "block";
    msg.className = "form-msg " + (ok ? "ok" : "err");
    msg.textContent = ok ? "Message envoyé." : (data.message || "Erreur d'envoi.");
    if (ok) { document.getElementById("wa-test-body").value = ""; loadMessages(); }
  });
}

const STAR_LABEL = { ONE: "★", TWO: "★★", THREE: "★★★", FOUR: "★★★★", FIVE: "★★★★★", STAR_RATING_UNSPECIFIED: "—" };

// Google Business Profile (voir migrations/039_google_business_profile.sql,
// lib/googleBusinessProfile.js). Pas de sélecteur de compte/fiche automatique :
// lister les comptes Google demande une API séparée non couverte par cette
// itération — l'admin colle le nom de compte/fiche trouvé dans Business
// Profile Manager, une seule fois par connexion.
async function renderGbp() {
  const el = document.getElementById("view-gbp");
  el.innerHTML = `
    <div class="topbar"><h1>Google Business Profile</h1></div>
    <div class="card">
      <h3 style="margin-bottom:6px;">Connexion OAuth</h3>
      <p class="meta" style="margin-bottom:14px;">Crée des identifiants OAuth2 "Application Web" dans Google Cloud Console (API activée : Business Profile), avec comme URI de redirection autorisée <code id="gbp-redirect-hint"></code>.</p>
      <div id="gbp-status" style="margin-bottom:14px;"></div>
      <div class="form-grid">
        <div class="field"><label>Client ID OAuth</label><input id="gbp-client-id"></div>
        <div class="field"><label>Client Secret OAuth</label><input id="gbp-client-secret" type="password"></div>
      </div>
      <button class="btn" id="gbp-settings-submit" style="width:auto; padding:11px 22px;">Enregistrer</button>
      <button class="dl-btn" id="gbp-connect-btn" style="margin-left:10px;">+ Connecter un compte Google</button>
      <p class="form-msg" id="gbp-settings-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Client</th><th>Compte</th><th>Fiche</th><th>Connecté le</th><th>Action</th></tr></thead><tbody id="gbp-conn-rows"></tbody></table>
    </div>
    <div class="empty" id="gbp-conn-empty" style="display:none;">Aucune connexion pour l'instant.</div>
    <div class="card" id="gbp-reviews-card" style="display:none;">
      <h3 style="margin-bottom:14px;">Avis — <span id="gbp-reviews-title"></span></h3>
      <div id="gbp-reviews-rows"></div>
    </div>
  `;
  document.getElementById("gbp-redirect-hint").textContent = `${location.origin}/api/admin/gbp-callback`;

  async function loadStatus() {
    const s = await aGet("/gbp-settings");
    if (!s) return;
    document.getElementById("gbp-status").innerHTML = `<span class="badge ${s.configured ? "ok" : ""}">${s.configured ? "Configuré" : "Non configuré"}</span>`;
  }
  await loadStatus();

  async function loadConnections() {
    const rows = await aGet("/gbp-connections");
    document.getElementById("gbp-conn-empty").style.display = rows && rows.length ? "none" : "block";
    document.getElementById("gbp-conn-rows").innerHTML = (rows || []).map(c => `
      <tr>
        <td>${c.client_name ? esc(c.client_name) : `<select data-set-gbp-client="${c.id}"><option value="">— choisir —</option></select>`}</td>
        <td>${c.account_name ? esc(c.account_name) : `<input data-gbp-account="${c.id}" placeholder="accounts/1234567" style="width:140px;">`}</td>
        <td>${c.location_name
          ? `${esc(c.location_title || c.location_name)}`
          : `<input data-gbp-location="${c.id}" placeholder="accounts/.../locations/..." style="width:200px;"> <button class="dl-btn" data-save-gbp-location="${c.id}">OK</button>`}</td>
        <td>${new Date(c.created_at).toLocaleDateString("fr-FR")}</td>
        <td style="white-space:nowrap;">
          ${c.location_name ? `<button class="dl-btn" data-sync-gbp="${c.id}">Synchroniser les avis</button> <button class="dl-btn" data-view-gbp-reviews="${c.id}" data-title="${esc(c.location_title || c.location_name)}">Voir les avis</button>` : ""}
          <button class="dl-btn" data-delete-gbp="${c.id}" style="background:var(--surface-2);">Supprimer</button>
        </td>
      </tr>
    `).join("");

    // Les <select> client restent vides par défaut (choix optionnel) — rempli
    // paresseusement seulement si des connexions sans client existent.
    if ((rows || []).some(c => !c.client_name)) {
      const clients = await aGet("/clients");
      document.querySelectorAll("[data-set-gbp-client]").forEach(sel => {
        sel.innerHTML += (clients || []).map(cl => `<option value="${cl.id}">${esc(cl.name)}</option>`).join("");
        sel.addEventListener("change", async () => { await aPost(`/gbp-connections/${sel.dataset.setGbpClient}/client`, { clientId: sel.value }); loadConnections(); });
      });
    }
  }
  await loadConnections();

  document.getElementById("gbp-settings-submit").addEventListener("click", async () => {
    const msg = document.getElementById("gbp-settings-msg");
    const { ok, data } = await aPost("/gbp-settings", {
      clientId: document.getElementById("gbp-client-id").value,
      clientSecret: document.getElementById("gbp-client-secret").value,
    });
    msg.style.display = "block";
    msg.className = "form-msg " + (ok ? "ok" : "err");
    msg.textContent = ok ? "Enregistré." : (data.error === "missing_fields" ? "Client ID et secret requis." : "Erreur.");
    if (ok) { document.getElementById("gbp-client-id").value = ""; document.getElementById("gbp-client-secret").value = ""; loadStatus(); }
  });

  document.getElementById("gbp-connect-btn").addEventListener("click", async () => {
    const data = await aGet("/gbp-connect");
    if (data && data.url) window.location.href = data.url;
    else alert("Configure d'abord le Client ID / Secret OAuth ci-dessus.");
  });

  document.getElementById("gbp-conn-rows").addEventListener("click", async (e) => {
    const save = e.target.closest("[data-save-gbp-location]");
    if (save) {
      const id = save.dataset.saveGbpLocation;
      const accountName = document.querySelector(`[data-gbp-account="${id}"]`).value.trim();
      const locationName = document.querySelector(`[data-gbp-location="${id}"]`).value.trim();
      if (!accountName || !locationName) return alert("Compte et fiche requis.");
      const { ok, data } = await aPost(`/gbp-connections/${id}/location`, { accountName, locationName, locationTitle: locationName });
      if (ok) loadConnections(); else alert(data.error || "Erreur.");
      return;
    }
    const del = e.target.closest("[data-delete-gbp]");
    if (del) {
      if (!confirm("Supprimer cette connexion ?")) return;
      await aDelete(`/gbp-connections/${del.dataset.deleteGbp}`);
      loadConnections();
      return;
    }
    const sync = e.target.closest("[data-sync-gbp]");
    if (sync) {
      sync.disabled = true; sync.textContent = "Synchronisation...";
      const { ok, data } = await aPost(`/gbp-connections/${sync.dataset.syncGbp}/sync`, {});
      alert(ok ? `${data.count} avis synchronisés.` : (data.message || "Erreur de synchronisation."));
      sync.disabled = false; sync.textContent = "Synchroniser les avis";
      return;
    }
    const view = e.target.closest("[data-view-gbp-reviews]");
    if (view) {
      currentGbpConnectionId = view.dataset.viewGbpReviews;
      await loadReviews(view.dataset.viewGbpReviews, view.dataset.title);
      return;
    }
    const reply = e.target.closest("[data-send-reply]");
    if (reply) {
      const input = document.querySelector(`[data-reply-input="${reply.dataset.sendReply}"]`);
      const comment = input.value.trim();
      if (!comment) return;
      const { ok, data } = await aPost(`/gbp-reviews/${reply.dataset.sendReply}/reply`, { comment });
      if (ok) await loadReviews(currentGbpConnectionId, document.getElementById("gbp-reviews-title").textContent);
      else alert(data.message || "Erreur d'envoi de la réponse.");
    }
  });

  let currentGbpConnectionId = null;
  async function loadReviews(connectionId, title) {
    const rows = await aGet(`/gbp-connections/${connectionId}/reviews`);
    document.getElementById("gbp-reviews-card").style.display = "block";
    document.getElementById("gbp-reviews-title").textContent = title;
    document.getElementById("gbp-reviews-rows").innerHTML = (rows || []).length ? rows.map(r => `
        <div style="padding:12px 0; border-top:1px solid var(--line);">
          <strong>${esc(r.reviewer_name) || "Anonyme"}</strong> <span style="color:var(--gold);">${STAR_LABEL[r.star_rating] || ""}</span>
          <p style="margin-top:4px;">${esc(r.comment)}</p>
          ${r.reply_comment
            ? `<p class="meta" style="margin-top:6px;">Réponse envoyée : ${esc(r.reply_comment)}</p>`
            : `<div style="margin-top:8px; display:flex; gap:8px;"><input data-reply-input="${r.id}" placeholder="Répondre à cet avis..." style="flex:1; padding:8px 10px; border-radius:8px; border:1px solid var(--line); background:var(--surface-2); color:var(--text);"><button class="dl-btn" data-send-reply="${r.id}">Envoyer</button></div>`}
        </div>
      `).join("") : `<p class="meta">Aucun avis synchronisé pour l'instant.</p>`;
  }
}

// Pages de dons (voir migrations/040_donations.sql, routes/donations.js) —
// réutilise les 4 passerelles réelles déjà branchées, aucune activation
// supplémentaire nécessaire ici.
async function renderDonationPages() {
  const el = document.getElementById("view-donations");
  el.innerHTML = `
    <div class="topbar"><h1>Pages de dons</h1></div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer une page de don</h3>
      <div class="form-grid">
        <div class="field"><label>Titre</label><input id="dp-title" placeholder="ex: Aide aux sinistrés"></div>
        <div class="field"><label>Slug (URL)</label><input id="dp-slug" placeholder="aide-sinistres"></div>
        <div class="field span-2"><label>Description</label><textarea id="dp-description"></textarea></div>
        <div class="field span-2"><label>Image de couverture (URL, optionnel)</label><input id="dp-cover"></div>
        <div class="field"><label>Statut</label><select id="dp-status"><option value="draft">Brouillon</option><option value="published">Publiée</option></select></div>
      </div>
      <button class="btn" id="dp-submit" style="width:auto; padding:11px 22px;">Créer</button>
      <p class="form-msg" id="dp-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Titre</th><th>Lien public</th><th>Statut</th><th>Créée le</th><th>Action</th></tr></thead><tbody id="dp-rows"></tbody></table>
    </div>
    <div class="empty" id="dp-empty" style="display:none;">Aucune page pour l'instant.</div>
    <div class="card" id="dp-donations-card" style="display:none;">
      <h3 style="margin-bottom:14px;">Dons reçus — <span id="dp-donations-title"></span></h3>
      <div class="card" style="padding:0; overflow:hidden;"><table><thead><tr><th>Donateur</th><th>E-mail</th><th>Montant</th><th>Statut</th><th>Date</th></tr></thead><tbody id="dp-donations-rows"></tbody></table></div>
    </div>
  `;

  async function loadPages() {
    const rows = await aGet("/donation-pages");
    document.getElementById("dp-empty").style.display = rows && rows.length ? "none" : "block";
    document.getElementById("dp-rows").innerHTML = (rows || []).map(p => `
      <tr>
        <td>${esc(p.title)}</td>
        <td><a href="/don.html?slug=${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">/don.html?slug=${esc(p.slug)}</a></td>
        <td><span class="badge ${p.status === "published" ? "ok" : "pending"}">${p.status === "published" ? "Publiée" : "Brouillon"}</span></td>
        <td>${new Date(p.created_at).toLocaleDateString("fr-FR")}</td>
        <td style="white-space:nowrap;">
          <button class="dl-btn" data-toggle-dp-status="${p.id}" data-status="${p.status === "published" ? "draft" : "published"}">${p.status === "published" ? "Dépublier" : "Publier"}</button>
          <button class="dl-btn" data-view-dp-donations="${p.id}" data-title="${esc(p.title)}">Voir les dons</button>
        </td>
      </tr>
    `).join("");
  }
  await loadPages();

  document.getElementById("dp-submit").addEventListener("click", async () => {
    const msg = document.getElementById("dp-msg");
    const { ok, data } = await aPost("/donation-pages", {
      title: document.getElementById("dp-title").value,
      slug: document.getElementById("dp-slug").value,
      description: document.getElementById("dp-description").value,
      coverImageUrl: document.getElementById("dp-cover").value,
      status: document.getElementById("dp-status").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Page créée.";
      ["title", "slug", "description", "cover"].forEach(f => document.getElementById(`dp-${f}`).value = "");
      loadPages();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "slug_taken" ? "Ce slug est déjà utilisé." : data.error === "missing_fields" ? "Titre et slug requis." : "Erreur.";
    }
  });

  document.getElementById("dp-rows").addEventListener("click", async (e) => {
    const toggle = e.target.closest("[data-toggle-dp-status]");
    if (toggle) {
      await aPost(`/donation-pages/${toggle.dataset.toggleDpStatus}`, { status: toggle.dataset.status });
      loadPages();
      return;
    }
    const view = e.target.closest("[data-view-dp-donations]");
    if (view) {
      const rows = await aGet(`/donation-pages/${view.dataset.viewDpDonations}/donations`);
      document.getElementById("dp-donations-card").style.display = "block";
      document.getElementById("dp-donations-title").textContent = view.dataset.title;
      document.getElementById("dp-donations-rows").innerHTML = (rows || []).length ? rows.map(d => `
        <tr>
          <td>${esc(d.donor_name) || "—"}</td><td>${esc(d.donor_email)}</td><td>$${Number(d.amount_usd).toFixed(2)}${d.payment_provider ? ` <span class="meta">(${d.payment_provider})</span>` : ""}</td>
          <td><span class="badge ${d.status === "completed" ? "ok" : d.status === "failed" ? "late" : "pending"}">${d.status}</span></td>
          <td>${new Date(d.created_at).toLocaleDateString("fr-FR")}</td>
        </tr>
      `).join("") : `<tr><td colspan="5" class="meta">Aucun don pour l'instant.</td></tr>`;
    }
  });
}

// A/B testing de texte/CTA (voir migrations/042_page_variants.sql,
// routes/pageVariants.js) — PAS un editeur visuel : chaque variante est un
// objet JSON {"cle": "texte de remplacement"} applique sur les elements
// data-ab="cle" d'une page (voir site/assets/abtest.js). La page "devis" est
// deja instrumentee comme exemple (hero.h1, hero.p, hero.cta) — toute autre
// page peut l'etre en ajoutant les memes attributs data-ab dans son HTML.
async function renderPageVariants() {
  const el = document.getElementById("view-page-variants");
  el.innerHTML = `
    <div class="topbar"><h1>A/B Testing (texte & CTA)</h1></div>
    <p class="meta" style="margin-bottom:18px;">Teste des variantes de texte/CTA sur une page du site — pas un éditeur visuel. Exemple déjà câblé : la page "devis" (clés <code>hero.h1</code>, <code>hero.p</code>, <code>hero.cta</code>). La répartition par visiteur est stable (cookie 90 jours).</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer une variante</h3>
      <div class="form-grid">
        <div class="field"><label>Page (ex: devis)</label><input id="pv-page" placeholder="devis"></div>
        <div class="field"><label>Clé de variante (ex: b)</label><input id="pv-variant" placeholder="b"></div>
        <div class="field span-2"><label>Libellé (optionnel)</label><input id="pv-label" placeholder="CTA plus direct"></div>
        <div class="field span-2"><label>Remplacements (JSON — ex: {"hero.cta":"Obtenir mon prix maintenant"})</label><textarea id="pv-overrides" placeholder='{"hero.h1":"...","hero.cta":"..."}'></textarea></div>
      </div>
      <button class="btn" id="pv-submit" style="width:auto; padding:11px 22px;">Créer</button>
      <p class="form-msg" id="pv-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Page</th><th>Variante</th><th>Libellé</th><th>Impressions</th><th>Conversions</th><th>Taux</th><th>Statut</th><th>Action</th></tr></thead><tbody id="pv-rows"></tbody></table>
    </div>
    <div class="empty" id="pv-empty" style="display:none;">Aucune variante pour l'instant.</div>
  `;

  async function loadVariants() {
    const rows = await aGet("/page-variants");
    document.getElementById("pv-empty").style.display = rows && rows.length ? "none" : "block";
    document.getElementById("pv-rows").innerHTML = (rows || []).map(v => `
      <tr>
        <td>${esc(v.page_key)}</td><td>${esc(v.variant_key)}</td><td>${esc(v.label) || "—"}</td>
        <td>${v.impressions}</td><td>${v.conversions}</td>
        <td>${v.conversionRate !== null ? v.conversionRate + "%" : "—"}</td>
        <td><span class="badge ${v.active ? "ok" : ""}">${v.active ? "Active" : "Désactivée"}</span></td>
        <td style="white-space:nowrap;">
          <button class="dl-btn" data-toggle-pv="${v.id}">${v.active ? "Désactiver" : "Activer"}</button>
          <button class="dl-btn" data-delete-pv="${v.id}" style="margin-left:6px; background:var(--surface-2);">Supprimer</button>
        </td>
      </tr>
    `).join("");
  }
  await loadVariants();

  document.getElementById("pv-submit").addEventListener("click", async () => {
    const msg = document.getElementById("pv-msg");
    const { ok, data } = await aPost("/page-variants", {
      pageKey: document.getElementById("pv-page").value,
      variantKey: document.getElementById("pv-variant").value,
      label: document.getElementById("pv-label").value,
      overridesJson: document.getElementById("pv-overrides").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Variante créée.";
      ["page", "variant", "label", "overrides"].forEach(f => document.getElementById(`pv-${f}`).value = "");
      loadVariants();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "variant_key_taken" ? "Cette clé de variante existe déjà pour cette page."
        : data.error === "invalid_overrides_json" ? "JSON invalide dans les remplacements."
        : data.error === "missing_fields" ? "Page et clé de variante requises." : "Erreur.";
    }
  });

  document.getElementById("pv-rows").addEventListener("click", async (e) => {
    const toggle = e.target.closest("[data-toggle-pv]");
    if (toggle) { await aPost(`/page-variants/${toggle.dataset.togglePv}/toggle`, {}); loadVariants(); return; }
    const del = e.target.closest("[data-delete-pv]");
    if (del) {
      if (!confirm("Supprimer cette variante et ses statistiques ?")) return;
      await aDelete(`/page-variants/${del.dataset.deletePv}`);
      loadVariants();
    }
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
        <td>${esc(a.name)}${a.displayName ? ` <span class="meta">(affiché : ${esc(a.displayName)})</span>` : ""}</td><td>${a.clientCount}</td><td>${new Date(a.createdAt).toLocaleDateString("fr-FR")}</td>
        <td>${a.lastUsedAt ? new Date(a.lastUsedAt).toLocaleString("fr-FR") : '<span class="meta">Jamais utilisée</span>'}</td>
        <td style="white-space:nowrap;">
          <button class="dl-btn" data-rotate-key="${a.id}">Régénérer la clé</button>
          <button class="dl-btn" data-brand-agency="${a.id}" data-display-name="${esc(a.displayName || "")}" data-logo-url="${esc(a.logoUrl || "")}" data-primary-color="${esc(a.primaryColor || "")}" data-support-email="${esc(a.supportEmail || "")}" style="margin-left:6px;">Marque blanche</button>
        </td>
      </tr>
      <tr id="ag-brand-row-${a.id}" style="display:none;"><td colspan="5" style="background:var(--surface-2);">
        <div class="form-grid" style="margin-top:14px;">
          <div class="field"><label>Nom affiché (remplace "Zile Group" dans l'Espace Client)</label><input id="ag-brand-name-${a.id}" value="${esc(a.displayName || "")}"></div>
          <div class="field"><label>URL du logo (optionnel)</label><input id="ag-brand-logo-${a.id}" value="${esc(a.logoUrl || "")}"></div>
          <div class="field"><label>Couleur principale (hex, ex: #e8b95b)</label><input id="ag-brand-color-${a.id}" value="${esc(a.primaryColor || "")}"></div>
          <div class="field"><label>E-mail support affiché (optionnel)</label><input id="ag-brand-email-${a.id}" value="${esc(a.supportEmail || "")}"></div>
        </div>
        <button class="btn" data-save-branding="${a.id}" style="width:auto; padding:9px 18px;">Enregistrer la marque blanche</button>
        <p class="form-msg" id="ag-brand-msg-${a.id}"></p>
      </td></tr>
    `).join("");
  }

  // Délégation d'événements, posée UNE fois sur le conteneur (survit aux
  // rafraîchissements de loadAgencyRows) : onclick="..." est bloqué par la CSP
  // (script-src-attr 'none').
  document.getElementById("ag-rows").addEventListener("click", async (e) => {
    const rotate = e.target.closest("[data-rotate-key]");
    if (rotate) {
      if (!confirm("Régénérer la clé API de cette agence ? L'ancienne clé cessera immédiatement de fonctionner.")) return;
      const { ok, data } = await aPost(`/agencies/${rotate.dataset.rotateKey}/rotate-key`, {});
      if (ok) showKey(data.apiKey);
      else alert(`Erreur : ${data.error || "réessaie."}`);
      return;
    }
    const brand = e.target.closest("[data-brand-agency]");
    if (brand) {
      const row = document.getElementById(`ag-brand-row-${brand.dataset.brandAgency}`);
      if (row) row.style.display = row.style.display === "none" ? "table-row" : "none";
      return;
    }
    const save = e.target.closest("[data-save-branding]");
    if (save) {
      const id = save.dataset.saveBranding;
      const msg = document.getElementById(`ag-brand-msg-${id}`);
      const { ok, data } = await aPost(`/agencies/${id}/branding`, {
        displayName: document.getElementById(`ag-brand-name-${id}`).value,
        logoUrl: document.getElementById(`ag-brand-logo-${id}`).value,
        primaryColor: document.getElementById(`ag-brand-color-${id}`).value,
        supportEmail: document.getElementById(`ag-brand-email-${id}`).value,
      });
      msg.style.display = "block";
      msg.className = "form-msg " + (ok ? "ok" : "err");
      msg.textContent = ok ? "Marque blanche enregistrée." : (data.error === "invalid_color" ? "Couleur invalide (format #rrggbb)." : "Erreur.");
      // Recharge differee : laisse le temps de voir le message avant que
      // loadAgencyRows() ne reconstruise la ligne (et l'efface) - meme souci
      // deja rencontre ailleurs dans ce fichier avec les messages de succes.
      if (ok) setTimeout(loadAgencyRows, 1200);
    }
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

// Prospection B2B par cold-email (cahier des charges : Pilier 2 "Pôle Digital,
// Prospection B2B & CRM"). Une seule fonction qui reconstruit TOUT le contenu de
// la vue à chaque appel (formulaire + tableau + brouillons) — les délégations
// d'événements posées à la fin sont donc sur des conteneurs toujours fraîchement
// créés, jamais de doublon de listener même si cette fonction est rappelée après
// une action (contrairement à un sous-rendu qui ne rafraîchirait qu'un morceau
// persistant — voir le commentaire de renderChurnRisk()/renderChurnOutreach()).
const B2B_STATUS_LABEL = { new: "Nouveau", contacted: "Contacté", replied: "A répondu", meeting: "RDV obtenu", won: "Gagné", lost: "Perdu" };
const B2B_STATUS_CLASS = { new: "", contacted: "pending", replied: "pending", meeting: "ok", won: "ok", lost: "late" };
const B2B_OUTREACH_STATUS_LABEL = { pending_review: "À relire", sent: "Envoyé", dismissed: "Ignoré", failed: "Échec d'envoi" };
const B2B_OUTREACH_STATUS_CLASS = { pending_review: "pending", sent: "ok", dismissed: "", failed: "late" };

async function renderB2bProspecting() {
  const el = document.getElementById("view-b2b-prospecting");
  el.innerHTML = `
    <div class="topbar"><h1>Prospection B2B</h1></div>
    <p class="meta" style="margin-bottom:18px;">Ajoute une entreprise ciblée ci-dessous — un agent Mastra rédige automatiquement un cold-email (puis des relances espacées de ${4} jours, 3 tentatives max) lors du balayage quotidien. Rien n'est envoyé sans ton clic "Envoyer" sur un brouillon.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Ajouter un prospect</h3>
      <div class="form-grid">
        <div class="field"><label>Nom de l'entreprise</label><input id="b2b-company"></div>
        <div class="field"><label>Nom du contact (optionnel)</label><input id="b2b-contact"></div>
        <div class="field"><label>Email</label><input id="b2b-email" type="email"></div>
        <div class="field"><label>Secteur</label><input id="b2b-sector" placeholder="ex: tourisme, banque, ONG..."></div>
        <div class="field"><label>Pays</label><input id="b2b-country" placeholder="ex: Haïti, États-Unis..."></div>
        <div class="field"><label>Notes (optionnel)</label><input id="b2b-notes"></div>
      </div>
      <button class="btn" id="b2b-submit" style="width:auto; padding:11px 22px;">Ajouter</button>
      <p class="form-msg" id="b2b-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Entreprise</th><th>Contact</th><th>Secteur</th><th>Pays</th><th>Statut</th><th>Emails envoyés</th><th></th></tr></thead><tbody id="b2b-rows"></tbody></table>
    </div>
    <div class="empty" id="b2b-empty" style="display:none;">Aucun prospect pour l'instant.</div>
    <div class="card" style="margin-top:18px;">
      <h3 style="margin-bottom:6px;">Brouillons de cold-email (agent Mastra)</h3>
      <p class="meta" style="margin-bottom:14px;">Rédigés automatiquement lors du balayage quotidien — relis avant d'envoyer, chaque envoi est réel (SMTP).</p>
      <div id="b2b-outreach-rows">Chargement…</div>
    </div>
  `;

  document.getElementById("b2b-submit").addEventListener("click", async () => {
    const msg = document.getElementById("b2b-msg");
    const { ok, data } = await aPost("/b2b-prospects", {
      companyName: document.getElementById("b2b-company").value,
      contactName: document.getElementById("b2b-contact").value,
      email: document.getElementById("b2b-email").value,
      sector: document.getElementById("b2b-sector").value,
      country: document.getElementById("b2b-country").value,
      notes: document.getElementById("b2b-notes").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Prospect ajouté.";
      renderB2bProspecting();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "email_already_tracked" ? "Cet email est déjà suivi." : "Erreur — vérifie les champs (nom et email requis).";
    }
  });

  const prospects = await aGet("/b2b-prospects");
  if (!prospects || prospects.length === 0) { document.getElementById("b2b-empty").style.display = "block"; }
  else {
    document.getElementById("b2b-rows").innerHTML = prospects.map(p => `
      <tr>
        <td>${esc(p.companyName)}</td>
        <td>${esc(p.contactName) || "—"}<br><span class="meta">${esc(p.email)}</span></td>
        <td>${esc(p.sector) || "—"}</td>
        <td>${esc(p.country) || "—"}</td>
        <td>
          <select data-prospect-status="${p.id}" style="padding:6px 8px; border-radius:6px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:12px;">
            ${Object.keys(B2B_STATUS_LABEL).map(s => `<option value="${s}" ${s === p.status ? "selected" : ""}>${B2B_STATUS_LABEL[s]}</option>`).join("")}
          </select>
        </td>
        <td>${p.emailsSent}${p.lastSentAt ? `<br><span class="meta">${new Date(p.lastSentAt).toLocaleDateString("fr-FR")}</span>` : ""}</td>
        <td><button class="dl-btn" data-delete-prospect="${p.id}">Supprimer</button></td>
      </tr>
    `).join("");
  }

  await renderB2bOutreachDrafts();

  document.getElementById("b2b-rows").addEventListener("change", async (e) => {
    const select = e.target.closest("[data-prospect-status]");
    if (!select) return;
    await aPatch(`/b2b-prospects/${select.dataset.prospectStatus}`, { status: select.value });
  });
  document.getElementById("b2b-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-delete-prospect]");
    if (!btn) return;
    if (!confirm("Supprimer ce prospect ? Son historique de cold-emails sera aussi supprimé.")) return;
    await aDelete(`/b2b-prospects/${btn.dataset.deleteProspect}`);
    renderB2bProspecting();
  });
  document.getElementById("b2b-outreach-rows").addEventListener("click", async (e) => {
    const sendBtn = e.target.closest("[data-send-outreach]");
    const dismissBtn = e.target.closest("[data-dismiss-outreach]");
    if (sendBtn) {
      if (!confirm("Envoyer ce cold-email maintenant ? L'envoi est réel et immédiat.")) return;
      const { ok, data } = await aPost(`/b2b-outreach/${sendBtn.dataset.sendOutreach}/send`, {});
      if (!ok) alert(data.error === "smtp_not_configured" ? "SMTP non configuré (voir server/.env.example) — copie le texte manuellement pour l'instant." : `Erreur : ${data.error || "réessaie."}`);
      renderB2bOutreachDrafts();
    } else if (dismissBtn) {
      if (!confirm("Ignorer ce brouillon ?")) return;
      await aPost(`/b2b-outreach/${dismissBtn.dataset.dismissOutreach}/dismiss`, {});
      renderB2bOutreachDrafts();
    }
  });
}

async function renderB2bOutreachDrafts() {
  const container = document.getElementById("b2b-outreach-rows");
  const rows = await aGet("/b2b-outreach");
  if (!rows || rows.length === 0) { container.innerHTML = `<p class="empty">Aucun brouillon pour l'instant.</p>`; return; }

  container.innerHTML = rows.map(o => `
    <div style="padding:12px 0; border-bottom:1px solid var(--line);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong>${esc(o.companyName)}</strong>
        <span class="meta">(${o.sequenceStep > 1 ? `relance n°${o.sequenceStep}` : "1er contact"}, ${new Date(o.createdAt).toLocaleDateString("fr-FR")})</span>
        <span class="badge ${B2B_OUTREACH_STATUS_CLASS[o.status] || ""}">${B2B_OUTREACH_STATUS_LABEL[o.status] || o.status}</span>
      </div>
      <p style="font-size:13px; margin-bottom:4px;"><strong>Objet :</strong> ${esc(o.subject)} <span class="meta">→ ${esc(o.email)}</span></p>
      <p style="font-size:14px; white-space:pre-wrap; margin-bottom:8px;">${esc(o.draftBody)}</p>
      ${o.error ? `<p class="meta" style="color:var(--danger);">Erreur : ${esc(o.error)}</p>` : ""}
      ${o.status === "pending_review" ? `
        <button class="dl-btn" data-send-outreach="${o.id}">Envoyer</button>
        <button class="dl-btn" style="margin-left:6px;" data-dismiss-outreach="${o.id}">Ignorer</button>
      ` : ""}
    </div>
  `).join("");
}

function fmtBytes(n) {
  if (n < 1024) return n + " o";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " Ko";
  return (n / (1024 * 1024)).toFixed(1) + " Mo";
}

// Rafraîchit uniquement le tableau — jamais renderDocuments() en entier après
// un envoi, qui effacerait le message de succès (même bug déjà corrigé
// ailleurs dans ce fichier, voir loadInvoiceRows()).
async function loadDocumentRows() {
  const rows = await aGet("/documents");
  const tbody = document.getElementById("doc-rows");
  const empty = document.getElementById("doc-empty");
  if (!rows || rows.length === 0) { empty.style.display = "block"; tbody.innerHTML = ""; return; }
  empty.style.display = "none";
  tbody.innerHTML = rows.map(d => `
    <tr>
      <td>${esc(d.client_name)}</td>
      <td>${esc(d.original_name)}${d.description ? ` <span class="meta">— ${esc(d.description)}</span>` : ""}</td>
      <td>${d.uploaded_by === "admin" ? "Zile Group" : "Client"}</td>
      <td>${fmtBytes(d.size)}</td>
      <td>${new Date(d.created_at).toLocaleDateString("fr-FR")}</td>
      <td style="white-space:nowrap;">
        <a class="dl-btn" href="${API}/${ADMIN_PATH}/documents/${d.id}/download">Télécharger</a>
        <button class="dl-btn" data-delete-doc="${d.id}" style="margin-left:6px; background:var(--surface-2);">Supprimer</button>
      </td>
    </tr>
  `).join("");
}

async function renderDocuments() {
  const el = document.getElementById("view-documents");
  el.innerHTML = `
    <div class="topbar"><h1>Coffre documentaire</h1></div>
    <p class="meta" style="margin-bottom:18px;">Fichiers échangés avec chaque client (contrats, livrables, exports) — visibles aussi depuis leur Espace Client. Type réel du fichier vérifié par ses octets, jamais par l'extension envoyée.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Stockage utilisé par client (facturation à l'usage)</h3>
      <div id="doc-storage-usage"></div>
    </div>
    <div class="card">
      <h3 style="margin-bottom:14px;">Envoyer un document à un client</h3>
      <div class="form-grid">
        <div class="field"><label>Client</label><select id="doc-client"></select></div>
        <div class="field"><label>Fichier (25 Mo max)</label><input id="doc-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.zip,.csv,.txt"></div>
        <div class="field span-2"><label>Description (optionnel)</label><input id="doc-description" maxlength="300"></div>
      </div>
      <button class="btn" id="doc-submit" style="width:auto; padding:11px 22px;">Envoyer</button>
      <p class="form-msg" id="doc-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Client</th><th>Fichier</th><th>Déposé par</th><th>Taille</th><th>Date</th><th>Action</th></tr></thead><tbody id="doc-rows"></tbody></table>
    </div>
    <div class="empty" id="doc-empty" style="display:none;">Aucun document pour l'instant.</div>
  `;

  const clients = await aGet("/clients");
  document.getElementById("doc-client").innerHTML = (clients || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  async function loadStorageUsage() {
    const rows = await aGet("/documents-storage-usage");
    document.getElementById("doc-storage-usage").innerHTML = (rows || []).map(r => `
      <div style="margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px;">
          <span>${esc(r.clientName)}</span><span class="meta">${fmtBytes(r.usedBytes)} / ${fmtBytes(r.quotaBytes)} (${r.percentUsed}%)</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, r.percentUsed)}%; background:${r.percentUsed >= 90 ? "var(--danger)" : "var(--gold)"};"></div></div>
      </div>
    `).join("") || `<p class="meta">Aucun client pour l'instant.</p>`;
  }
  await loadStorageUsage();

  await loadDocumentRows();

  document.getElementById("doc-submit").addEventListener("click", async () => {
    const msg = document.getElementById("doc-msg");
    const fileInput = document.getElementById("doc-file");
    msg.style.display = "none";
    if (!fileInput.files[0]) return;

    const fd = new FormData();
    fd.append("clientId", document.getElementById("doc-client").value);
    fd.append("file", fileInput.files[0]);
    fd.append("description", document.getElementById("doc-description").value);

    const { ok, data } = await aUpload("/documents", fd);
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Document envoyé.";
      fileInput.value = ""; document.getElementById("doc-description").value = "";
      loadDocumentRows();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "invalid_file_type" ? "Type de fichier non autorisé."
        : data.error === "missing_client" ? "Choisis un client."
        : data.message || "Erreur — réessaie.";
    }
  });

  document.getElementById("doc-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-delete-doc]");
    if (!btn) return;
    if (!confirm("Supprimer définitivement ce document ?")) return;
    await aDelete(`/documents/${btn.dataset.deleteDoc}`);
    loadDocumentRows();
  });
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

// Répertoire de freelances par spécialisation (cahier des charges, Pilier 3
// "Agence-Réseau"). Une seule fonction qui reconstruit TOUTE la vue à chaque
// appel (formulaire + filtre + tableau) — les délégations d'événements posées à
// la fin sont donc sur des conteneurs toujours fraîchement créés, jamais de
// doublon de listener (même principe que renderB2bProspecting()).
const FREELANCER_AVAILABILITY_LABEL = { disponible: "Disponible", occupe: "Occupé", indisponible: "Indisponible" };
const FREELANCER_RATE_UNIT_LABEL = { heure: "/heure", jour: "/jour", projet: "/projet" };

async function renderFreelancers() {
  const el = document.getElementById("view-freelancers");
  el.innerHTML = `
    <div class="topbar"><h1>Freelances</h1></div>
    <p class="meta" style="margin-bottom:18px;">Répertoire de consultants externes mobilisables à la demande pour des appels d'offres techniques (médical, juridique, tech, traduction...) sans les embaucher en interne.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Ajouter un freelance</h3>
      <div class="form-grid">
        <div class="field"><label>Nom</label><input id="fl-name"></div>
        <div class="field"><label>Email</label><input id="fl-email" type="email"></div>
        <div class="field"><label>Spécialisation</label><input id="fl-spec" placeholder="ex: rédaction médicale, développement web, droit, traduction..."></div>
        <div class="field"><label>Langues (optionnel)</label><input id="fl-langs" placeholder="ex: créole, français, anglais"></div>
        <div class="field"><label>Tarif ($, optionnel)</label><input id="fl-rate" type="number" min="0" step="0.01"></div>
        <div class="field"><label>Unité</label><select id="fl-rate-unit"><option value="projet">Par projet</option><option value="jour">Par jour</option><option value="heure">Par heure</option></select></div>
        <div class="field"><label>Notes (optionnel)</label><input id="fl-notes" placeholder="portfolio, expérience passée..."></div>
      </div>
      <button class="btn" id="fl-submit" style="width:auto; padding:11px 22px;">Ajouter</button>
      <p class="form-msg" id="fl-msg"></p>
    </div>
    <div class="card">
      <div class="field"><label>Filtrer par spécialisation, langue ou nom</label><input id="fl-filter" placeholder="ex: traduction, créole, Jean..."></div>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Nom</th><th>Spécialisation</th><th>Langues</th><th>Tarif</th><th>Disponibilité</th><th>Statut</th><th></th></tr></thead><tbody id="fl-rows"></tbody></table>
    </div>
    <div class="empty" id="fl-empty" style="display:none;">Aucun freelance pour l'instant.</div>
  `;

  document.getElementById("fl-submit").addEventListener("click", async () => {
    const msg = document.getElementById("fl-msg");
    const rateVal = document.getElementById("fl-rate").value;
    const { ok, data } = await aPost("/freelancers", {
      name: document.getElementById("fl-name").value,
      email: document.getElementById("fl-email").value,
      specialization: document.getElementById("fl-spec").value,
      languages: document.getElementById("fl-langs").value,
      rateUsd: rateVal === "" ? null : Number(rateVal),
      rateUnit: document.getElementById("fl-rate-unit").value,
      notes: document.getElementById("fl-notes").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Freelance ajouté.";
      ["fl-name", "fl-email", "fl-spec", "fl-langs", "fl-rate", "fl-notes"].forEach(id => document.getElementById(id).value = "");
      loadFreelancerRows();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "email_already_tracked" ? "Cet email est déjà dans le répertoire." : "Erreur — vérifie les champs (nom, email et spécialisation requis).";
    }
  });

  document.getElementById("fl-filter").addEventListener("input", () => renderFreelancerTable());

  await loadFreelancerRows();

  // Délégation d'événements posée UNE fois sur le conteneur (survit aux
  // rafraîchissements de loadFreelancerRows) : onclick="..." est bloqué par la
  // CSP (script-src-attr 'none').
  document.getElementById("fl-rows").addEventListener("change", async (e) => {
    const select = e.target.closest("[data-fl-availability]");
    if (!select) return;
    await aPatch(`/freelancers/${select.dataset.flAvailability}`, { availability: select.value });
  });
  document.getElementById("fl-rows").addEventListener("click", async (e) => {
    const toggleBtn = e.target.closest("[data-fl-toggle-status]");
    const deleteBtn = e.target.closest("[data-fl-delete]");
    if (toggleBtn) {
      const newStatus = toggleBtn.dataset.flToggleStatus === "active" ? "inactive" : "active";
      await aPatch(`/freelancers/${toggleBtn.dataset.flId}`, { status: newStatus });
      loadFreelancerRows();
    } else if (deleteBtn) {
      if (!confirm("Retirer ce freelance du répertoire ?")) return;
      await aDelete(`/freelancers/${deleteBtn.dataset.flDelete}`);
      loadFreelancerRows();
    }
  });
}

let freelancerCache = [];
async function loadFreelancerRows() {
  freelancerCache = (await aGet("/freelancers")) || [];
  renderFreelancerTable();
}

function renderFreelancerTable() {
  const filterVal = (document.getElementById("fl-filter")?.value || "").toLowerCase().trim();
  const filtered = freelancerCache.filter(f =>
    !filterVal || [f.name, f.specialization, f.languages].some(v => (v || "").toLowerCase().includes(filterVal))
  );
  const emptyEl = document.getElementById("fl-empty");
  if (filtered.length === 0) { emptyEl.style.display = "block"; document.getElementById("fl-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("fl-rows").innerHTML = filtered.map(f => `
    <tr>
      <td>${esc(f.name)}<br><span class="meta">${esc(f.email)}</span></td>
      <td>${esc(f.specialization)}</td>
      <td>${esc(f.languages) || "—"}</td>
      <td>${f.rateUsd !== null ? `$${f.rateUsd.toFixed(2)} ${FREELANCER_RATE_UNIT_LABEL[f.rateUnit]}` : "—"}</td>
      <td>
        <select data-fl-availability="${f.id}" style="padding:6px 8px; border-radius:6px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:12px;">
          ${Object.keys(FREELANCER_AVAILABILITY_LABEL).map(a => `<option value="${a}" ${a === f.availability ? "selected" : ""}>${FREELANCER_AVAILABILITY_LABEL[a]}</option>`).join("")}
        </select>
      </td>
      <td><span class="badge ${f.status === "active" ? "ok" : ""}">${f.status === "active" ? "Actif" : "Inactif"}</span></td>
      <td style="white-space:nowrap;">
        <button class="dl-btn" data-fl-toggle-status="${f.status}" data-fl-id="${f.id}">${f.status === "active" ? "Désactiver" : "Réactiver"}</button>
        <button class="dl-btn" style="margin-left:6px;" data-fl-delete="${f.id}">Retirer</button>
      </td>
    </tr>
  `).join("");
}

// Alliances B2B ponctuelles avec d'autres agences (cahier des charges, Pilier 3
// "Agence-Réseau" : soumissionner ensemble sur de grands projets
// multisectoriels). Deux sous-sections dans une seule vue : le répertoire
// d'agences partenaires, et le suivi des dossiers d'appel d'offres communs
// (many-to-many — un dossier peut impliquer plusieurs agences alliées).
const ALLIANCE_STATUS_LABEL = { prospection: "Prospection", actif: "Actif", inactif: "Inactif" };
const JOINT_BID_STATUS_LABEL = { identifie: "Identifié", en_preparation: "En préparation", soumis: "Soumis", gagne: "Gagné", perdu: "Perdu" };

async function renderAlliances() {
  const el = document.getElementById("view-alliances");
  el.innerHTML = `
    <div class="topbar"><h1>Alliances B2B</h1></div>
    <p class="meta" style="margin-bottom:18px;">Alliances ponctuelles avec d'autres agences ou studios (en Haïti ou à l'étranger) pour soumissionner ensemble sur de grands projets multisectoriels — sans masse salariale fixe.</p>

    <div class="card">
      <h3 style="margin-bottom:14px;">Ajouter une agence partenaire</h3>
      <div class="form-grid">
        <div class="field"><label>Nom de l'agence</label><input id="aa-name"></div>
        <div class="field"><label>Contact</label><input id="aa-contact"></div>
        <div class="field"><label>Email</label><input id="aa-email" type="email"></div>
        <div class="field"><label>Pays</label><input id="aa-country" placeholder="ex: Haïti, France, États-Unis..."></div>
        <div class="field"><label>Expertise</label><input id="aa-expertise" placeholder="ex: développement web, énergie, finance complexe..."></div>
        <div class="field"><label>Notes (optionnel)</label><input id="aa-notes"></div>
      </div>
      <button class="btn" id="aa-submit" style="width:auto; padding:11px 22px;">Ajouter</button>
      <p class="form-msg" id="aa-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Agence</th><th>Contact</th><th>Pays</th><th>Expertise</th><th>Relation</th><th></th></tr></thead><tbody id="aa-rows"></tbody></table>
    </div>
    <div class="empty" id="aa-empty" style="display:none;">Aucune agence partenaire pour l'instant.</div>

    <div class="card" style="margin-top:28px;">
      <h3 style="margin-bottom:14px;">Nouveau dossier d'appel d'offres commun</h3>
      <div class="form-grid">
        <div class="field"><label>Titre du projet</label><input id="jb-title" placeholder="ex: Refonte digitale — ministère X"></div>
        <div class="field"><label>Secteur</label><input id="jb-sector"></div>
        <div class="field"><label>Client / appel d'offres (optionnel)</label><input id="jb-client"></div>
        <div class="field"><label>Échéance (optionnel)</label><input id="jb-deadline" type="date"></div>
        <div class="field span-2"><label>Agences alliées sur ce dossier (Ctrl/Cmd+clic pour en choisir plusieurs)</label><select id="jb-allies" multiple size="4"></select></div>
        <div class="field span-2"><label>Description</label><textarea id="jb-description" placeholder="Ce que le projet implique, pourquoi une alliance est nécessaire..."></textarea></div>
      </div>
      <button class="btn" id="jb-submit" style="width:auto; padding:11px 22px;">Créer le dossier</button>
      <p class="form-msg" id="jb-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Projet</th><th>Secteur</th><th>Agences alliées</th><th>Échéance</th><th>Statut</th><th></th></tr></thead><tbody id="jb-rows"></tbody></table>
    </div>
    <div class="empty" id="jb-empty" style="display:none;">Aucun dossier pour l'instant.</div>
  `;

  document.getElementById("aa-submit").addEventListener("click", async () => {
    const msg = document.getElementById("aa-msg");
    const { ok, data } = await aPost("/alliance-agencies", {
      agencyName: document.getElementById("aa-name").value,
      contactName: document.getElementById("aa-contact").value,
      email: document.getElementById("aa-email").value,
      country: document.getElementById("aa-country").value,
      expertise: document.getElementById("aa-expertise").value,
      notes: document.getElementById("aa-notes").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Agence partenaire ajoutée.";
      ["aa-name", "aa-contact", "aa-email", "aa-country", "aa-expertise", "aa-notes"].forEach(id => document.getElementById(id).value = "");
      await loadAllianceAgencyRows();
      populateJointBidAllyOptions();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "email_already_tracked" ? "Cet email est déjà dans le répertoire." : "Erreur — vérifie les champs (nom, email et expertise requis).";
    }
  });

  document.getElementById("jb-submit").addEventListener("click", async () => {
    const msg = document.getElementById("jb-msg");
    const allyIds = Array.from(document.getElementById("jb-allies").selectedOptions).map(o => Number(o.value));
    const { ok, data } = await aPost("/joint-bids", {
      title: document.getElementById("jb-title").value,
      sector: document.getElementById("jb-sector").value,
      clientName: document.getElementById("jb-client").value,
      deadline: document.getElementById("jb-deadline").value || null,
      description: document.getElementById("jb-description").value,
      allyIds,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Dossier créé.";
      ["jb-title", "jb-sector", "jb-client", "jb-deadline", "jb-description"].forEach(id => document.getElementById(id).value = "");
      document.getElementById("jb-allies").selectedIndex = -1;
      loadJointBidRows();
    } else {
      msg.className = "form-msg err"; msg.textContent = "Erreur — vérifie les champs (titre et secteur requis).";
    }
  });

  await loadAllianceAgencyRows();
  populateJointBidAllyOptions();
  await loadJointBidRows();

  // Délégations d'événements posées UNE fois (survivent aux rafraîchissements
  // de loadAllianceAgencyRows/loadJointBidRows) : onclick="..." est bloqué par
  // la CSP (script-src-attr 'none').
  document.getElementById("aa-rows").addEventListener("change", async (e) => {
    const select = e.target.closest("[data-aa-status]");
    if (!select) return;
    await aPatch(`/alliance-agencies/${select.dataset.aaStatus}`, { relationshipStatus: select.value });
  });
  document.getElementById("aa-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-aa-delete]");
    if (!btn) return;
    if (!confirm("Retirer cette agence du répertoire d'alliances ?")) return;
    await aDelete(`/alliance-agencies/${btn.dataset.aaDelete}`);
    await loadAllianceAgencyRows();
    populateJointBidAllyOptions();
  });
  document.getElementById("jb-rows").addEventListener("change", async (e) => {
    const select = e.target.closest("[data-jb-status]");
    if (!select) return;
    await aPatch(`/joint-bids/${select.dataset.jbStatus}`, { status: select.value });
  });
  document.getElementById("jb-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-jb-delete]");
    if (!btn) return;
    if (!confirm("Supprimer ce dossier d'appel d'offres ?")) return;
    await aDelete(`/joint-bids/${btn.dataset.jbDelete}`);
    loadJointBidRows();
  });
}

let allianceAgencyCache = [];
async function loadAllianceAgencyRows() {
  allianceAgencyCache = (await aGet("/alliance-agencies")) || [];
  const emptyEl = document.getElementById("aa-empty");
  if (allianceAgencyCache.length === 0) { emptyEl.style.display = "block"; document.getElementById("aa-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("aa-rows").innerHTML = allianceAgencyCache.map(a => `
    <tr>
      <td>${esc(a.agencyName)}</td>
      <td>${esc(a.contactName) || "—"}<br><span class="meta">${esc(a.email)}</span></td>
      <td>${esc(a.country) || "—"}</td>
      <td>${esc(a.expertise)}</td>
      <td>
        <select data-aa-status="${a.id}" style="padding:6px 8px; border-radius:6px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:12px;">
          ${Object.keys(ALLIANCE_STATUS_LABEL).map(s => `<option value="${s}" ${s === a.relationshipStatus ? "selected" : ""}>${ALLIANCE_STATUS_LABEL[s]}</option>`).join("")}
        </select>
      </td>
      <td><button class="dl-btn" data-aa-delete="${a.id}">Retirer</button></td>
    </tr>
  `).join("");
}

function populateJointBidAllyOptions() {
  const select = document.getElementById("jb-allies");
  if (!select) return;
  select.innerHTML = allianceAgencyCache.map(a => `<option value="${a.id}">${esc(a.agencyName)}</option>`).join("");
}

async function loadJointBidRows() {
  const rows = (await aGet("/joint-bids")) || [];
  const emptyEl = document.getElementById("jb-empty");
  if (rows.length === 0) { emptyEl.style.display = "block"; document.getElementById("jb-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("jb-rows").innerHTML = rows.map(b => `
    <tr>
      <td>${esc(b.title)}${b.clientName ? `<br><span class="meta">${esc(b.clientName)}</span>` : ""}</td>
      <td>${esc(b.sector)}</td>
      <td>${b.allies.length ? b.allies.map(a => esc(a.agencyName)).join(", ") : "—"}</td>
      <td>${b.deadline ? new Date(b.deadline).toLocaleDateString("fr-FR") : "—"}</td>
      <td>
        <select data-jb-status="${b.id}" style="padding:6px 8px; border-radius:6px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:12px;">
          ${Object.keys(JOINT_BID_STATUS_LABEL).map(s => `<option value="${s}" ${s === b.status ? "selected" : ""}>${JOINT_BID_STATUS_LABEL[s]}</option>`).join("")}
        </select>
      </td>
      <td><button class="dl-btn" data-jb-delete="${b.id}">Supprimer</button></td>
    </tr>
  `).join("");
}

// Comptes d'influenceurs IA (cahier des charges, Pilier 4 "Diffusion
// internationale via IA"). Seule Facebook publie réellement (configurée via
// "Brancher Facebook" sur une persona) — les autres plateformes restent des
// brouillons à publier manuellement, voir le texte d'intro affiché à l'admin.
const INFLUENCER_PLATFORM_LABEL = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", linkedin: "LinkedIn", x: "X", youtube: "YouTube" };
const INFLUENCER_POST_STATUS_LABEL = { pending_review: "À relire", published: "Publié", dismissed: "Ignoré", failed: "Échec" };
const INFLUENCER_POST_STATUS_CLASS = { pending_review: "pending", published: "ok", dismissed: "", failed: "late" };

async function renderAiInfluencers() {
  const el = document.getElementById("view-ai-influencers");
  el.innerHTML = `
    <div class="topbar"><h1>Influenceurs IA</h1></div>
    <p class="meta" style="margin-bottom:18px;">Chaque persona cible UNE plateforme — le style diffère trop d'une plateforme à l'autre pour un seul ton. Un brouillon est rédigé automatiquement chaque jour par persona active. Seule Facebook publie réellement une fois branchée (Page + token) ; les autres restent des brouillons à copier/coller toi-même.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer une persona</h3>
      <div class="form-grid">
        <div class="field"><label>Nom de la persona</label><input id="ai-name"></div>
        <div class="field"><label>Plateforme</label>
          <select id="ai-platform">
            <option value="facebook">Facebook</option>
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="linkedin">LinkedIn</option>
            <option value="x">X</option>
            <option value="youtube">YouTube</option>
          </select>
        </div>
        <div class="field span-2"><label>Niche</label><input id="ai-niche" placeholder="ex: marketing digital en Haïti, voyage Caraïbes..."></div>
        <div class="field span-2"><label>Ton / personnalité (optionnel)</label><textarea id="ai-voice" placeholder="ex: enthousiaste, tutoie sa communauté, utilise des emojis avec parcimonie..."></textarea></div>
      </div>
      <button class="btn" id="ai-submit" style="width:auto; padding:11px 22px;">Créer</button>
      <p class="form-msg" id="ai-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Persona</th><th>Plateforme</th><th>Niche</th><th>Statut</th><th>Facebook branché</th><th></th></tr></thead><tbody id="ai-rows"></tbody></table>
    </div>
    <div class="empty" id="ai-empty" style="display:none;">Aucune persona pour l'instant.</div>

    <div class="card" style="margin-top:28px;">
      <h3 style="margin-bottom:6px;">Brouillons de publication</h3>
      <p class="meta" style="margin-bottom:14px;">Rédigés automatiquement une fois par jour et par persona active — relis avant de publier ou de marquer comme publié manuellement.</p>
      <div id="ai-post-rows">Chargement…</div>
    </div>
  `;

  document.getElementById("ai-submit").addEventListener("click", async () => {
    const msg = document.getElementById("ai-msg");
    const { ok, data } = await aPost("/ai-influencers", {
      name: document.getElementById("ai-name").value,
      niche: document.getElementById("ai-niche").value,
      voice: document.getElementById("ai-voice").value,
      platform: document.getElementById("ai-platform").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Persona créée — le premier brouillon arrivera lors du prochain balayage quotidien.";
      ["ai-name", "ai-niche", "ai-voice"].forEach(id => document.getElementById(id).value = "");
      loadInfluencerRows();
    } else {
      msg.className = "form-msg err"; msg.textContent = "Erreur — vérifie les champs (nom, niche et plateforme requis).";
    }
  });

  await loadInfluencerRows();
  await renderInfluencerPostRows();

  // Délégations d'événements posées UNE fois (survivent aux rafraîchissements
  // de loadInfluencerRows/renderInfluencerPostRows) : onclick="..." est bloqué
  // par la CSP (script-src-attr 'none').
  document.getElementById("ai-rows").addEventListener("click", async (e) => {
    const toggleBtn = e.target.closest("[data-ai-toggle-status]");
    const connectBtn = e.target.closest("[data-ai-connect]");
    const deleteBtn = e.target.closest("[data-ai-delete]");
    if (toggleBtn) {
      const newStatus = toggleBtn.dataset.aiToggleStatus === "active" ? "paused" : "active";
      await aPatch(`/ai-influencers/${toggleBtn.dataset.aiId}`, { status: newStatus });
      loadInfluencerRows();
    } else if (connectBtn) {
      const pageId = prompt("ID de la Page Facebook :");
      if (!pageId) return;
      const token = prompt("Token d'accès Page Facebook (permission pages_manage_posts) :");
      if (!token) return;
      const { ok, data } = await aPost(`/ai-influencers/${connectBtn.dataset.aiConnect}/meta-token`, { facebookPageId: pageId, accessToken: token });
      if (ok) { alert("Facebook branché pour cette persona."); loadInfluencerRows(); }
      else alert(`Erreur : ${data.error || "réessaie."}`);
    } else if (deleteBtn) {
      if (!confirm("Supprimer cette persona et tous ses brouillons ?")) return;
      await aDelete(`/ai-influencers/${deleteBtn.dataset.aiDelete}`);
      loadInfluencerRows();
      renderInfluencerPostRows();
    }
  });

  document.getElementById("ai-post-rows").addEventListener("click", async (e) => {
    const publishBtn = e.target.closest("[data-aip-publish]");
    const markBtn = e.target.closest("[data-aip-mark-published]");
    const dismissBtn = e.target.closest("[data-aip-dismiss]");
    if (publishBtn) {
      if (!confirm("Publier maintenant sur Facebook ? L'envoi est réel et immédiat.")) return;
      const { ok, data } = await aPost(`/influencer-posts/${publishBtn.dataset.aipPublish}/publish`, {});
      if (!ok) alert(data.message || `Erreur : ${data.error || "réessaie."}`);
      renderInfluencerPostRows();
    } else if (markBtn) {
      await aPost(`/influencer-posts/${markBtn.dataset.aipMarkPublished}/mark-published`, {});
      renderInfluencerPostRows();
    } else if (dismissBtn) {
      if (!confirm("Ignorer ce brouillon ?")) return;
      await aPost(`/influencer-posts/${dismissBtn.dataset.aipDismiss}/dismiss`, {});
      renderInfluencerPostRows();
    }
  });
}

async function loadInfluencerRows() {
  const rows = (await aGet("/ai-influencers")) || [];
  const emptyEl = document.getElementById("ai-empty");
  if (rows.length === 0) { emptyEl.style.display = "block"; document.getElementById("ai-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("ai-rows").innerHTML = rows.map(p => `
    <tr>
      <td>${esc(p.name)}</td>
      <td>${INFLUENCER_PLATFORM_LABEL[p.platform]}</td>
      <td>${esc(p.niche)}</td>
      <td><span class="badge ${p.status === "active" ? "ok" : ""}">${p.status === "active" ? "Active" : "En pause"}</span></td>
      <td>${p.platform === "facebook" ? (p.facebookPageId ? `<span class="badge ok">Branché</span>` : `<button class="dl-btn" data-ai-connect="${p.id}">Brancher Facebook</button>`) : "—"}</td>
      <td style="white-space:nowrap;">
        <button class="dl-btn" data-ai-toggle-status="${p.status}" data-ai-id="${p.id}">${p.status === "active" ? "Mettre en pause" : "Réactiver"}</button>
        <button class="dl-btn" style="margin-left:6px;" data-ai-delete="${p.id}">Supprimer</button>
      </td>
    </tr>
  `).join("");
}

async function renderInfluencerPostRows() {
  const container = document.getElementById("ai-post-rows");
  const rows = (await aGet("/influencer-posts")) || [];
  if (rows.length === 0) { container.innerHTML = `<p class="empty">Aucun brouillon pour l'instant.</p>`; return; }

  container.innerHTML = rows.map(p => `
    <div style="padding:12px 0; border-bottom:1px solid var(--line);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong>${esc(p.influencerName)}</strong>
        <span class="meta">(${INFLUENCER_PLATFORM_LABEL[p.platform]}, ${new Date(p.createdAt).toLocaleDateString("fr-FR")})</span>
        <span class="badge ${INFLUENCER_POST_STATUS_CLASS[p.status] || ""}">${INFLUENCER_POST_STATUS_LABEL[p.status] || p.status}</span>
      </div>
      <p style="font-size:14px; white-space:pre-wrap; margin-bottom:8px;">${esc(p.captionDraft)}</p>
      ${p.error ? `<p class="meta" style="color:var(--danger);">Erreur : ${esc(p.error)}</p>` : ""}
      ${p.status === "pending_review" ? `
        ${p.platform === "facebook" ? `<button class="dl-btn" data-aip-publish="${p.id}">Publier sur Facebook</button>` : ""}
        <button class="dl-btn" style="margin-left:6px;" data-aip-mark-published="${p.id}">Marquer comme publié (manuel)</button>
        <button class="dl-btn" style="margin-left:6px;" data-aip-dismiss="${p.id}">Ignorer</button>
      ` : ""}
    </div>
  `).join("");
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
const INVOICE_KIND_LABEL = { deposit: "Acompte", balance: "Solde", full: "Facture", subscription: "Abonnement" };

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
      <h3 style="margin-bottom:6px;">Nouveau contrat (acompte + solde)</h3>
      <p class="meta" style="margin-bottom:14px;">Règle de l'agence : chaque contrat exige un acompte de 40 à 50% à la signature — ceci crée toujours DEUX factures liées (acompte immédiat + solde à l'échéance choisie), jamais une seule.</p>
      <div class="form-grid">
        <div class="field"><label>Client</label><select id="ct-client"></select></div>
        <div class="field"><label>Montant total du contrat ($)</label><input id="ct-total" type="number" min="1" step="0.01"></div>
        <div class="field"><label>Pourcentage d'acompte (40 à 50%)</label><input id="ct-pct" type="number" min="40" max="50" value="40"></div>
        <div class="field"><label>Échéance du solde</label><input id="ct-due" type="date"></div>
      </div>
      <button class="btn" id="ct-submit" style="width:auto; padding:11px 22px;">Créer le contrat</button>
      <p class="form-msg" id="ct-msg"></p>
    </div>
    <div class="card">
      <h3 style="margin-bottom:6px;">Passerelles de paiement</h3>
      <p class="meta" style="margin-bottom:14px;">Une fois configurées, tes clients peuvent payer leurs factures en ligne depuis leur Espace Client — le statut passe "Payée" automatiquement (webhook Stripe, ou vérification serveur pour PayPal/MonCash), plus besoin de cliquer "Marquer payée" à la main.</p>
      <div id="pay-settings-status" style="margin-bottom:14px;"></div>
      <div class="form-grid">
        <div class="field"><label>Stripe — clé secrète</label><input id="pay-stripe-key" type="password" placeholder="sk_live_... ou sk_test_..."></div>
        <div class="field"><label>Stripe — secret de webhook (optionnel)</label><input id="pay-stripe-webhook" type="password" placeholder="whsec_..."></div>
      </div>
      <button class="dl-btn" id="pay-stripe-submit">Enregistrer Stripe</button>
      <div class="form-grid" style="margin-top:18px;">
        <div class="field"><label>PayPal — Client ID</label><input id="pay-paypal-id"></div>
        <div class="field"><label>PayPal — Client Secret</label><input id="pay-paypal-secret" type="password"></div>
        <div class="field"><label>PayPal — Mode</label><select id="pay-paypal-mode"><option value="sandbox">Sandbox (test)</option><option value="live">Live (réel)</option></select></div>
      </div>
      <button class="dl-btn" id="pay-paypal-submit">Enregistrer PayPal</button>
      <div class="form-grid" style="margin-top:18px;">
        <div class="field"><label>MonCash — Client ID</label><input id="pay-moncash-id"></div>
        <div class="field"><label>MonCash — Client Secret</label><input id="pay-moncash-secret" type="password"></div>
        <div class="field"><label>MonCash — Mode</label><select id="pay-moncash-mode"><option value="sandbox">Sandbox (test)</option><option value="live">Live (réel)</option></select></div>
      </div>
      <button class="dl-btn" id="pay-moncash-submit">Enregistrer MonCash</button>
      <div class="form-grid" style="margin-top:18px;">
        <div class="field"><label>Natcash — Clé privée</label><input id="pay-natcash-pk" type="password"></div>
        <div class="field"><label>Natcash — Code partenaire</label><input id="pay-natcash-partner"></div>
        <div class="field"><label>Natcash — Code fonction</label><input id="pay-natcash-func"></div>
        <div class="field"><label>Natcash — Nom d'utilisateur</label><input id="pay-natcash-user"></div>
        <div class="field"><label>Natcash — Mot de passe</label><input id="pay-natcash-pass" type="password"></div>
        <div class="field"><label>Natcash — URL de callback</label><input id="pay-natcash-callback" placeholder="https://..."></div>
        <div class="field"><label>Natcash — Mode</label><select id="pay-natcash-mode"><option value="sandbox">Sandbox (test)</option><option value="live">Live (réel)</option></select></div>
      </div>
      <p class="meta" style="margin:8px 0;">⚠️ Intégration reconstruite depuis un SDK communautaire non-officiel (Natcom ne publie pas de documentation publique) — à valider avec Natcom avant toute mise en production réelle.</p>
      <button class="dl-btn" id="pay-natcash-submit">Enregistrer Natcash</button>
      <p class="form-msg" id="pay-msg"></p>
    </div>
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
      <table><thead><tr><th>Facture</th><th>Type</th><th>Client</th><th>Montant</th><th>Statut</th><th>Budget pub</th><th>Honoraires</th><th></th></tr></thead><tbody id="inv-rows"></tbody></table>
    </div>
    <div class="empty" id="inv-empty" style="display:none;">Aucune facture pour l'instant.</div>
  `;
  updateAccountingExportLinks();
  document.getElementById("exp-from").addEventListener("change", updateAccountingExportLinks);
  document.getElementById("exp-to").addEventListener("change", updateAccountingExportLinks);

  const clients = await aGet("/clients");
  document.getElementById("ct-client").innerHTML = (clients || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  document.getElementById("ct-submit").addEventListener("click", async () => {
    const msg = document.getElementById("ct-msg");
    const totalAmount = Number(document.getElementById("ct-total").value);
    const depositPct = Number(document.getElementById("ct-pct").value);
    const { ok, data } = await aPost("/invoices", {
      clientId: Number(document.getElementById("ct-client").value),
      totalAmount, depositPct,
      balanceDueDate: document.getElementById("ct-due").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok";
      msg.textContent = `Contrat créé — acompte ${data.deposit.code} (${data.deposit.amount.toFixed(2)} $) + solde ${data.balance.code} (${data.balance.amount.toFixed(2)} $).`;
      document.getElementById("ct-total").value = "";
      // Rafraîchit UNIQUEMENT le tableau (pas renderInvoicesLedger() en entier,
      // qui reconstruirait #ct-msg et effacerait le message qu'on vient d'afficher
      // — même bug déjà vu et corrigé pour la révélation de clé d'agence).
      loadInvoiceRows();
    } else {
      const errMsg = {
        invalid_deposit_pct: "Le pourcentage d'acompte doit être entre 40 et 50%.",
        invalid_total_amount: "Montant total invalide.",
        invalid_balance_due_date: "Échéance du solde invalide.",
        client_not_found: "Client introuvable.",
      }[data.error] || "Erreur — vérifie les champs.";
      msg.className = "form-msg err"; msg.textContent = errMsg;
    }
  });

  async function loadPaymentSettingsStatus() {
    const s = await aGet("/payment-settings");
    if (!s) return;
    const line = (label, ok, extra) => `<span class="badge ${ok ? "ok" : ""}" style="margin-right:8px;">${label} : ${ok ? "Configuré" : "Non configuré"}${extra ? ` (${extra})` : ""}</span>`;
    document.getElementById("pay-settings-status").innerHTML =
      line("Stripe", s.stripe.configured) + line("PayPal", s.paypal.configured, s.paypal.mode) + line("MonCash", s.moncash.configured, s.moncash.mode) + line("Natcash", s.natcash.configured, s.natcash.mode);
  }
  await loadPaymentSettingsStatus();

  const payMsg = document.getElementById("pay-msg");
  document.getElementById("pay-stripe-submit").addEventListener("click", async () => {
    const { ok, data } = await aPost("/payment-settings/stripe", {
      secretKey: document.getElementById("pay-stripe-key").value,
      webhookSecret: document.getElementById("pay-stripe-webhook").value,
    });
    payMsg.style.display = "block";
    payMsg.className = "form-msg " + (ok ? "ok" : "err");
    payMsg.textContent = ok ? "Stripe enregistré." : (data.error === "missing_secret_key" ? "Clé secrète requise." : "Erreur.");
    if (ok) { document.getElementById("pay-stripe-key").value = ""; document.getElementById("pay-stripe-webhook").value = ""; loadPaymentSettingsStatus(); }
  });
  document.getElementById("pay-paypal-submit").addEventListener("click", async () => {
    const { ok, data } = await aPost("/payment-settings/paypal", {
      clientId: document.getElementById("pay-paypal-id").value,
      clientSecret: document.getElementById("pay-paypal-secret").value,
      mode: document.getElementById("pay-paypal-mode").value,
    });
    payMsg.style.display = "block";
    payMsg.className = "form-msg " + (ok ? "ok" : "err");
    payMsg.textContent = ok ? "PayPal enregistré." : (data.error === "missing_fields" ? "Client ID et secret requis." : "Erreur.");
    if (ok) { document.getElementById("pay-paypal-id").value = ""; document.getElementById("pay-paypal-secret").value = ""; loadPaymentSettingsStatus(); }
  });
  document.getElementById("pay-moncash-submit").addEventListener("click", async () => {
    const { ok, data } = await aPost("/payment-settings/moncash", {
      clientId: document.getElementById("pay-moncash-id").value,
      clientSecret: document.getElementById("pay-moncash-secret").value,
      mode: document.getElementById("pay-moncash-mode").value,
    });
    payMsg.style.display = "block";
    payMsg.className = "form-msg " + (ok ? "ok" : "err");
    payMsg.textContent = ok ? "MonCash enregistré." : (data.error === "missing_fields" ? "Client ID et secret requis." : "Erreur.");
    if (ok) { document.getElementById("pay-moncash-id").value = ""; document.getElementById("pay-moncash-secret").value = ""; loadPaymentSettingsStatus(); }
  });
  document.getElementById("pay-natcash-submit").addEventListener("click", async () => {
    const { ok, data } = await aPost("/payment-settings/natcash", {
      privateKey: document.getElementById("pay-natcash-pk").value,
      partnerCode: document.getElementById("pay-natcash-partner").value,
      functionCode: document.getElementById("pay-natcash-func").value,
      username: document.getElementById("pay-natcash-user").value,
      password: document.getElementById("pay-natcash-pass").value,
      callbackUrl: document.getElementById("pay-natcash-callback").value,
      mode: document.getElementById("pay-natcash-mode").value,
    });
    payMsg.style.display = "block";
    payMsg.className = "form-msg " + (ok ? "ok" : "err");
    payMsg.textContent = ok ? "Natcash enregistré." : (data.error === "missing_fields" ? "Tous les champs Natcash sont requis." : "Erreur.");
    if (ok) {
      ["pk", "partner", "func", "user", "pass", "callback"].forEach(f => document.getElementById(`pay-natcash-${f}`).value = "");
      loadPaymentSettingsStatus();
    }
  });

  await loadInvoiceRows();

  // Délégation d'événements posée UNE fois sur le conteneur (survit aux
  // rafraîchissements de loadInvoiceRows) : onclick="..." est bloqué par la CSP
  // (script-src-attr 'none').
  document.getElementById("inv-rows").addEventListener("click", (e) => {
    const paidBtn = e.target.closest("[data-mark-paid]");
    if (paidBtn) {
      if (!confirm("Marquer cette facture comme payée ?")) return;
      (async () => {
        const { ok } = await aPost(`/invoices/${paidBtn.dataset.markPaid}/mark-paid`, {});
        if (ok) loadInvoiceRows();
      })();
      return;
    }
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
      if (ok) loadInvoiceRows();
      else alert(`Erreur : ${data.error || "réessaie."}`);
    })();
  });
}

async function loadInvoiceRows() {
  const rows = await aGet("/invoices");
  const emptyEl = document.getElementById("inv-empty");
  if (!rows || rows.length === 0) { emptyEl.style.display = "block"; return; }
  emptyEl.style.display = "none";

  document.getElementById("inv-rows").innerHTML = rows.map(i => `
    <tr>
      <td>${esc(i.code)}</td>
      <td>${i.kind === "full" ? "—" : `${INVOICE_KIND_LABEL[i.kind]}${i.depositPct ? ` (${i.depositPct}%)` : ""}`}</td>
      <td>${esc(i.client)}</td><td>${i.amount.toFixed(2)} ${i.currency}</td>
      <td><span class="badge ${INVOICE_STATUS_CLASS[i.status] || ""}">${INVOICE_STATUS_LABEL[i.status] || i.status}</span></td>
      <td>${i.adBudgetUsd !== null ? `$${i.adBudgetUsd.toFixed(2)}` : "—"}</td>
      <td>${i.agencyFeeUsd !== null ? `$${i.agencyFeeUsd.toFixed(2)}` : "—"}</td>
      <td>
        <button class="dl-btn" data-edit-breakdown="${i.id}" data-amount="${i.amount}" data-ad-budget="${i.adBudgetUsd ?? ""}" data-agency-fee="${i.agencyFeeUsd ?? ""}">${i.adBudgetUsd !== null ? "Modifier" : "Ventiler"}</button>
        ${i.status !== "paid" ? `<button class="dl-btn" style="margin-left:6px;" data-mark-paid="${i.id}">Marquer payée</button>` : ""}
      </td>
    </tr>
  `).join("");
}

// Abonnements récurrents (cahier des charges, section 1 "Modèle économique" :
// CRM/automatisation/gestion digitale) — une facture d'abonnement est générée
// automatiquement par le balayage quotidien (voir lib/subscriptionScheduler.js),
// visible ensuite dans l'onglet "Grand livre (factures)".
const SUBSCRIPTION_CYCLE_LABEL = { mensuel: "Mensuel", trimestriel: "Trimestriel", annuel: "Annuel" };
const SUBSCRIPTION_STATUS_LABEL = { active: "Actif", paused: "En pause", cancelled: "Annulé" };
const SUBSCRIPTION_STATUS_CLASS = { active: "ok", paused: "pending", cancelled: "late" };

async function renderSubscriptions() {
  const el = document.getElementById("view-subscriptions");
  el.innerHTML = `
    <div class="topbar"><h1>Abonnements récurrents</h1></div>
    <p class="meta" style="margin-bottom:18px;">CRM, automatisation, gestion digitale — un abonnement génère automatiquement une facture à chaque échéance (visible dans le Grand livre), sans jamais prélever de paiement réel.</p>
    <div class="card">
      <h3 style="margin-bottom:14px;">Créer un abonnement</h3>
      <div class="form-grid">
        <div class="field"><label>Client</label><select id="sub-client"></select></div>
        <div class="field"><label>Libellé</label><input id="sub-label" placeholder="ex: CRM mensuel, Gestion digitale..."></div>
        <div class="field"><label>Montant par cycle ($)</label><input id="sub-amount" type="number" min="1" step="0.01"></div>
        <div class="field"><label>Fréquence</label>
          <select id="sub-cycle">
            <option value="mensuel">Mensuel</option>
            <option value="trimestriel">Trimestriel</option>
            <option value="annuel">Annuel</option>
          </select>
        </div>
      </div>
      <button class="btn" id="sub-submit" style="width:auto; padding:11px 22px;">Créer l'abonnement</button>
      <p class="form-msg" id="sub-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Client</th><th>Libellé</th><th>Montant</th><th>Fréquence</th><th>Statut</th><th>Prochaine échéance</th><th></th></tr></thead><tbody id="sub-rows"></tbody></table>
    </div>
    <div class="empty" id="sub-empty" style="display:none;">Aucun abonnement pour l'instant.</div>
  `;

  const clients = await aGet("/clients");
  document.getElementById("sub-client").innerHTML = (clients || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  document.getElementById("sub-submit").addEventListener("click", async () => {
    const msg = document.getElementById("sub-msg");
    const { ok, data } = await aPost("/subscriptions", {
      clientId: Number(document.getElementById("sub-client").value),
      label: document.getElementById("sub-label").value,
      amountUsd: Number(document.getElementById("sub-amount").value),
      billingCycle: document.getElementById("sub-cycle").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Abonnement créé — la première facture sera générée lors du prochain balayage quotidien.";
      document.getElementById("sub-label").value = "";
      document.getElementById("sub-amount").value = "";
      loadSubscriptionRows();
    } else {
      msg.className = "form-msg err";
      msg.textContent = data.error === "missing_label" ? "Le libellé est requis." : data.error === "invalid_amount" ? "Montant invalide." : "Erreur — vérifie les champs.";
    }
  });

  await loadSubscriptionRows();

  // Délégation d'événements posée UNE fois (survit aux rafraîchissements de
  // loadSubscriptionRows) : onclick="..." est bloqué par la CSP (script-src-attr 'none').
  document.getElementById("sub-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-sub-status]");
    if (!btn) return;
    const newStatus = btn.dataset.subStatus;
    if (newStatus === "cancelled" && !confirm("Annuler définitivement cet abonnement ? Aucune autre facture ne sera générée.")) return;
    await aPatch(`/subscriptions/${btn.dataset.subId}`, { status: newStatus });
    loadSubscriptionRows();
  });
}

async function loadSubscriptionRows() {
  const rows = await aGet("/subscriptions");
  const emptyEl = document.getElementById("sub-empty");
  if (!rows || rows.length === 0) { emptyEl.style.display = "block"; document.getElementById("sub-rows").innerHTML = ""; return; }
  emptyEl.style.display = "none";

  document.getElementById("sub-rows").innerHTML = rows.map(s => `
    <tr>
      <td>${esc(s.clientName)}</td>
      <td>${esc(s.label)}</td>
      <td>${s.amountUsd.toFixed(2)} ${s.currency}</td>
      <td>${SUBSCRIPTION_CYCLE_LABEL[s.billingCycle]}</td>
      <td><span class="badge ${SUBSCRIPTION_STATUS_CLASS[s.status] || ""}">${SUBSCRIPTION_STATUS_LABEL[s.status]}</span></td>
      <td>${s.status === "cancelled" ? "—" : new Date(s.nextBillingDate).toLocaleDateString("fr-FR")}</td>
      <td style="white-space:nowrap;">
        ${s.status === "active" ? `<button class="dl-btn" data-sub-status="paused" data-sub-id="${s.id}">Mettre en pause</button>` : ""}
        ${s.status === "paused" ? `<button class="dl-btn" data-sub-status="active" data-sub-id="${s.id}">Reprendre</button>` : ""}
        ${s.status !== "cancelled" ? `<button class="dl-btn" style="margin-left:6px;" data-sub-status="cancelled" data-sub-id="${s.id}">Annuler</button>` : ""}
      </td>
    </tr>
  `).join("");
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

const SUB_STATUS_LABEL = { pending_payment: "En attente de paiement", active: "Actif", cancelled: "Annulé" };
const ESCROW_ACTIONS = {
  published: [["fund", "Marquer financée (reçu hors passerelle)"], ["cancel", "Annuler"]],
  funded: [["dispute", "Signaler un litige"]],
  delivered: [["validate", "Valider la livraison"], ["dispute", "Signaler un litige"]],
  validated: [["release", "Libérer les fonds (payé au créateur hors plateforme)"]],
};
const ESCROW_STATUS_LABEL_ADMIN = { published: "Publiée", funded: "Financée", delivered: "Livrée", validated: "Validée", released: "Fonds libérés", disputed: "En litige", cancelled: "Annulée" };

// Paliers Hub Créateurs + missions à fonds bloqués (voir routes/hubAdmin.js).
// Les créateurs qui paient par Stripe/PayPal/MonCash/Natcash sont désormais
// activés automatiquement (routes/hub.js) — cette vue ne sert plus qu'aux
// paiements reçus HORS de ces 4 passerelles (virement, espèces...) et à la
// gestion du cycle de vie des missions à fonds bloqués (la libération des
// fonds reste toujours manuelle : aucun rail de paiement sortant n'existe ici).
async function renderHubCreators() {
  const el = document.getElementById("view-hub-creators");
  el.innerHTML = `
    <div class="topbar"><h1>Hub Créateurs — Paliers & Escrow</h1></div>
    <p class="meta" style="margin-bottom:18px;">Un créateur qui paie par Stripe/PayPal/MonCash/Natcash est activé automatiquement. Cette page ne sert plus qu'aux paiements reçus HORS de ces passerelles, et à la gestion des missions à fonds bloqués.</p>

    <div class="card">
      <h3 style="margin-bottom:6px;">Demandes de palier en attente</h3>
      <p class="meta" style="margin-bottom:14px;">Active un palier manuellement si le créateur a payé autrement (virement, espèces...).</p>
      <div class="card" style="padding:0; overflow:hidden;"><table><thead><tr><th>Créateur</th><th>Palier demandé</th><th>Statut</th><th>Date</th><th>Action</th></tr></thead><tbody id="hub-sub-rows"></tbody></table></div>
      <div class="empty" id="hub-sub-empty" style="display:none;">Aucune demande en attente.</div>
    </div>

    <div class="card">
      <h3 style="margin-bottom:14px;">Créer une mission à fonds bloqués</h3>
      <div class="form-grid">
        <div class="field"><label>Créateur</label><select id="esc-creator"></select></div>
        <div class="field"><label>Client-marque (optionnel — sponsorise le financement)</label><select id="esc-client"><option value="">—</option></select></div>
        <div class="field"><label>Titre</label><input id="esc-title" placeholder="ex: Vidéo UGC lancement produit"></div>
        <div class="field"><label>Montant ($)</label><input id="esc-amount" type="number" min="1" step="0.01"></div>
      </div>
      <button class="btn" id="esc-submit" style="width:auto; padding:11px 22px;">Créer la mission</button>
      <p class="form-msg" id="esc-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden;">
      <table><thead><tr><th>Créateur</th><th>Client-marque</th><th>Titre</th><th>Montant</th><th>Statut</th><th>Action</th></tr></thead><tbody id="esc-rows"></tbody></table>
    </div>
    <div class="empty" id="esc-empty" style="display:none;">Aucune mission pour l'instant.</div>
  `;

  const [plansRes, creatorsRes, clients] = await Promise.all([
    fetch(`${API}/hub/plans`).then(r => r.json()).catch(() => ({ plans: [] })),
    hGet("/creators"), aGet("/clients"),
  ]);
  const planLabel = Object.fromEntries((plansRes.plans || []).map(p => [p.key, p.label]));
  const creators = (creatorsRes && creatorsRes.creators) || [];

  document.getElementById("esc-creator").innerHTML = creators.map(c => `<option value="${c.id}">${esc(c.name)} (${esc(c.handle || "")})</option>`).join("");
  document.getElementById("esc-client").innerHTML += (clients || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  async function loadSubscriptions() {
    const data = await hGet("/subscriptions");
    const rows = (data && data.subscriptions || []).filter(s => s.status === "pending_payment");
    const tbody = document.getElementById("hub-sub-rows");
    document.getElementById("hub-sub-empty").style.display = rows.length ? "none" : "block";
    tbody.innerHTML = rows.map(s => `
      <tr>
        <td>${esc(s.creator_name)} <span class="meta">(${esc(s.creator_email)})</span></td>
        <td>${planLabel[s.plan] || s.plan}</td>
        <td><span class="badge pending">${SUB_STATUS_LABEL[s.status] || s.status}</span></td>
        <td>${new Date(s.started_at).toLocaleDateString("fr-FR")}</td>
        <td><button class="dl-btn" data-activate-sub="${s.creator_id}" data-plan="${s.plan}">Activer (paiement reçu hors passerelle)</button></td>
      </tr>
    `).join("");
  }

  async function loadEscrow() {
    const data = await hGet("/escrow");
    const missions = (data && data.missions) || [];
    const tbody = document.getElementById("esc-rows");
    document.getElementById("esc-empty").style.display = missions.length ? "none" : "block";
    const creatorName = id => { const c = creators.find(c => c.id === id); return c ? c.name : `#${id}`; };
    tbody.innerHTML = missions.map(m => `
      <tr>
        <td>${esc(creatorName(m.creator_id))}</td>
        <td>${m.brand_client_id ? "#" + m.brand_client_id : "—"}</td>
        <td>${esc(m.title)}</td>
        <td>$${Number(m.amount).toFixed(2)}${m.payment_provider ? ` <span class="meta">(${m.payment_provider})</span>` : ""}</td>
        <td><span class="badge ${["funded", "validated", "released"].includes(m.status) ? "ok" : m.status === "disputed" ? "late" : "pending"}">${ESCROW_STATUS_LABEL_ADMIN[m.status] || m.status}</span></td>
        <td style="white-space:nowrap;">${(ESCROW_ACTIONS[m.status] || []).map(([action, label]) => `<button class="dl-btn" style="margin:2px;" data-escrow-action="${m.id}" data-action="${action}">${label}</button>`).join("")}</td>
      </tr>
    `).join("");
  }

  await loadSubscriptions();
  await loadEscrow();

  document.getElementById("hub-sub-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-activate-sub]");
    if (!btn) return;
    const providerRef = prompt("Référence du paiement reçu (ex: virement #1234, optionnel) :") || "";
    const { ok } = await hPost(`/creators/${btn.dataset.activateSub}/plan`, { plan: btn.dataset.plan, providerRef });
    if (ok) loadSubscriptions(); else alert("Erreur — réessaie.");
  });

  document.getElementById("esc-submit").addEventListener("click", async () => {
    const msg = document.getElementById("esc-msg");
    const { ok, data } = await hPost("/escrow", {
      creatorId: document.getElementById("esc-creator").value,
      brandClientId: document.getElementById("esc-client").value || null,
      title: document.getElementById("esc-title").value,
      amount: document.getElementById("esc-amount").value,
    });
    msg.style.display = "block";
    if (ok) {
      msg.className = "form-msg ok"; msg.textContent = "Mission créée.";
      document.getElementById("esc-title").value = ""; document.getElementById("esc-amount").value = "";
      loadEscrow();
    } else {
      msg.className = "form-msg err"; msg.textContent = data.error || "Erreur — vérifie les champs.";
    }
  });

  document.getElementById("esc-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-escrow-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    let body = {};
    if (action === "fund" || action === "release") {
      body.providerRef = prompt("Référence du paiement (ex: virement #1234, optionnel) :") || "";
    } else if (action === "dispute") {
      body.reason = prompt("Raison du litige :") || "";
    } else if (action === "cancel" && !confirm("Annuler cette mission ?")) {
      return;
    }
    const { ok, data } = await hPost(`/escrow/${btn.dataset.escrowAction}/${action}`, body);
    if (ok) loadEscrow(); else alert(data.error || "Erreur — réessaie.");
  });
}

document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("login-form")) initAdminLogin();
  else if (document.getElementById("admin-shell")) initAdminDashboard();
});


