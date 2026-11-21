const API = "/api";

async function apiAdminLogin(email, password) {
  return fetch(`${API}/admin-auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
    body: JSON.stringify({ email, password }),
  });
}
async function apiAdminLogout() {
  await fetch(`${API}/admin-auth/logout`, { method: "POST", credentials: "include" });
  window.location.href = "index.html";
}
async function apiAdminMe() {
  const res = await fetch(`${API}/admin-auth/me`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function aGet(path) {
  const res = await fetch(`${API}/admin${path}`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function aPost(path, body) {
  const res = await fetch(`${API}/admin${path}`, {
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

function loadView(view) {
  if (view === "overview") renderOverview();
  else if (view === "leads") renderLeads();
  else if (view === "audits") renderAudits();
  else if (view === "clients") renderClients();
  else if (view === "partners") renderPartners();
  else if (view === "commissions") renderCommissions();
  else if (view === "creators") renderCreatorApplications();
  else if (view === "missions") renderMissions();
  else if (view === "counters") renderCounters();
  else if (view === "videos") renderVideoQueue();
  else if (view === "security") renderSecurity();
}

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

async function renderLeads() {
  const el = document.getElementById("view-leads");
  el.innerHTML = `<div class="topbar"><h1>Leads (formulaire de contact)</h1></div><div class="card" style="padding:0; overflow:hidden;"><table><thead><tr><th>Nom</th><th>Email</th><th>Entreprise</th><th>Intérêt</th><th>Message</th><th>Date</th></tr></thead><tbody id="leads-rows"></tbody></table></div><div class="empty" id="leads-empty" style="display:none;">Aucun lead pour l'instant.</div>`;
  const rows = await aGet("/leads");
  if (!rows || rows.length === 0) { document.getElementById("leads-empty").style.display = "block"; return; }
  document.getElementById("leads-rows").innerHTML = rows.map(l => `
    <tr><td>${l.name}</td><td>${l.email}</td><td>${l.company || "—"}</td><td>${l.branch}</td><td style="max-width:260px;">${l.message}</td><td>${new Date(l.created_at).toLocaleDateString("fr-FR")}</td></tr>
  `).join("");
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
      </div>
      <button class="btn" id="cl-submit" style="width:auto; padding:11px 22px;">Créer le client</button>
      <p class="form-msg" id="cl-msg"></p>
    </div>
    <div class="card" style="padding:0; overflow:hidden; margin-top:18px;">
      <table><thead><tr><th>Entreprise</th><th>Email de connexion</th><th>Statut</th><th>Total facturé</th></tr></thead><tbody id="clients-rows"></tbody></table>
    </div>`;

  document.getElementById("cl-submit").addEventListener("click", async () => {
    const msg = document.getElementById("cl-msg");
    const { ok, data } = await aPost("/clients", {
      companyName: document.getElementById("cl-company").value,
      contactName: document.getElementById("cl-contact").value,
      email: document.getElementById("cl-email").value,
      password: document.getElementById("cl-password").value,
    });
    msg.style.display = "block";
    if (ok) { msg.className = "form-msg ok"; msg.textContent = "Client créé — il peut se connecter sur /app/ avec ces identifiants."; renderClients(); }
    else { msg.className = "form-msg err"; msg.textContent = data.error === "email_taken" ? "Cet email est déjà utilisé." : "Erreur — vérifie que tous les champs sont remplis (mot de passe 8+ caractères)."; }
  });

  const rows = await aGet("/clients");
  if (rows) {
    document.getElementById("clients-rows").innerHTML = rows.map(c => `
      <tr><td>${c.name}</td><td>${c.loginEmail || "—"}</td><td><span class="badge ${c.status === 'active' ? 'ok' : 'late'}">${c.status}</span></td><td>$${c.totalInvoiced}</td></tr>
    `).join("");
  }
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
      <td><a href="/api/admin/videos/${v.id}/file" target="_blank" style="color:var(--gold);">${v.originalName}</a></td>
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
    const res = await fetch(`${API}/admin-auth/change-password`, {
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
        <button class="dl-btn" onclick="approveCreator(${a.id})">Approuver</button>
        <button class="dl-btn" style="margin-left:6px; color:var(--danger,#ff6161);" onclick="rejectCreator(${a.id})">Refuser</button>
      ` : ""}</td>
    </tr>
  `).join("");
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
          ${m.status === "assignee" ? `<button class="dl-btn" onclick="setMissionStatus(${m.id},'livre')">Marquer livrée</button>` : ""}
          ${m.status === "livre" ? `<button class="dl-btn" onclick="setMissionStatus(${m.id},'valide')">Valider (+10 pts)</button>` : ""}
          ${m.status === "valide" ? `<button class="dl-btn" onclick="setMissionStatus(${m.id},'paye')">Marquer payée</button>` : ""}
        </td>
      </tr>
    `).join("");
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


