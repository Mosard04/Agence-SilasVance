const API = "/api";

async function apiPartnerLogin(email, password) {
  return fetch(`${API}/partner-auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
}
async function apiPartnerLogout() {
  await fetch(`${API}/partner-auth/logout`, { method: "POST", credentials: "include" });
  window.location.href = "index.html";
}
async function apiPartnerMe() {
  const res = await fetch(`${API}/partner-auth/me`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function apiCommissions() {
  const res = await fetch(`${API}/commissions`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}

function initPartnerLogin() {
  (async () => {
    const me = await apiPartnerMe();
    if (me) { window.location.href = "dashboard.html"; return; }
  })();

  const form = document.getElementById("login-form");
  const errorEl = document.getElementById("login-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.style.display = "none";
    const email = document.getElementById("login-email").value;
    const pass = document.getElementById("login-password").value;
    const res = await apiPartnerLogin(email, pass);
    if (res.ok) {
      window.location.href = "dashboard.html";
    } else {
      const data = await res.json().catch(() => ({}));
      errorEl.textContent = data.message || "Identifiants incorrects.";
      errorEl.style.display = "block";
    }
  });

  document.getElementById("fill-demo").addEventListener("click", () => {
    document.getElementById("login-email").value = "partenaire@demo.com";
    document.getElementById("login-password").value = "demo123";
  });
}

const STATUS_LABEL = { pending: "En attente", due: "Dû", paid_out: "Versé" };
const STATUS_CLASS = { pending: "", due: "pending", paid_out: "ok" };

async function initPartnerDashboard() {
  document.getElementById("logout-btn").addEventListener("click", apiPartnerLogout);

  const me = await apiPartnerMe();
  if (!me) { window.location.href = "index.html"; return; }

  document.getElementById("p-name").textContent = me.name;
  document.getElementById("p-initial").textContent = me.name.charAt(0);

  if (me.type === "creator") {
    document.getElementById("p-role").textContent = `${me.role} — ${me.tier} (${me.points} pts)`;
    const navMissions = document.getElementById("nav-missions");
    if (navMissions) navMissions.style.display = "flex";
  } else {
    document.getElementById("p-role").textContent = `${me.role} — ${me.department} (${me.commissionRate}%)`;
  }

  document.querySelectorAll(".nav-item").forEach(item => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach(i => i.classList.remove("active"));
      item.classList.add("active");
      document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
      document.getElementById("view-" + item.dataset.view).classList.add("active");
      if (item.dataset.view === "videos") loadVideos();
      if (item.dataset.view === "missions") loadMissions(me);
    });
  });

  const pwForm = document.getElementById("pw-form");
  if (pwForm) {
    pwForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = document.getElementById("pw-msg");
      const btn = document.getElementById("pw-submit");
      btn.disabled = true;
      msg.style.display = "none";
      try {
        const res = await fetch(`${API}/partner-auth/password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            current: document.getElementById("pw-current").value,
            next: document.getElementById("pw-next").value,
          }),
        });
        const data = await res.json().catch(() => ({}));
        msg.style.display = "block";
        if (res.ok) {
          msg.style.color = "var(--ok)";
          msg.textContent = "Mot de passe changé avec succès.";
          pwForm.reset();
        } else {
          msg.style.color = "var(--danger, #ff6161)";
          msg.textContent = data.message || "Mot de passe actuel incorrect ou nouveau mot de passe trop faible.";
        }
      } catch (err) {
        msg.style.display = "block";
        msg.style.color = "var(--danger, #ff6161)";
        msg.textContent = "Erreur réseau — réessaie.";
      } finally {
        btn.disabled = false;
      }
    });
  }

  const videoForm = document.getElementById("video-form");
  if (videoForm) {
    videoForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = document.getElementById("v-msg");
      const btn = document.getElementById("v-submit");
      const fileInput = document.getElementById("v-file");
      if (!fileInput.files[0]) return;

      btn.disabled = true;
      const formData = new FormData();
      formData.append("video", fileInput.files[0]);
      formData.append("client", document.getElementById("v-client").value);
      formData.append("platform", document.getElementById("v-platform").value);
      formData.append("description", document.getElementById("v-desc").value);

      try {
        const res = await fetch(`${API}/videos`, { method: "POST", credentials: "include", body: formData });
        msg.style.display = "block";
        if (res.ok) {
          msg.style.color = "var(--ok)";
          msg.textContent = "Vidéo envoyée — elle apparaît ci-dessous avec le statut « Soumise ».";
          videoForm.reset();
          loadVideos();
        } else {
          const data = await res.json().catch(() => ({}));
          msg.style.color = "var(--danger, #ff6161)";
          msg.textContent = data.message || "Erreur lors de l'envoi.";
        }
      } catch (err) {
        msg.style.display = "block";
        msg.style.color = "var(--danger, #ff6161)";
        msg.textContent = "Erreur réseau — réessaie.";
      } finally {
        btn.disabled = false;
      }
    });
  }

  await loadCommissions();
}

const VIDEO_STATUS_LABEL = { submitted: "Soumise", in_review: "En révision", approved: "Approuvée", published: "Publiée", rejected: "Refusée" };
const VIDEO_STATUS_CLASS = { submitted: "", in_review: "pending", approved: "ok", published: "ok", rejected: "late" };

async function loadVideos() {
  const res = await fetch(`${API}/videos`, { credentials: "include" });
  if (!res.ok) return;
  const rows = await res.json();
  const tbody = document.getElementById("video-rows");
  if (rows.length === 0) { document.getElementById("video-empty").style.display = "block"; tbody.innerHTML = ""; return; }
  document.getElementById("video-empty").style.display = "none";
  tbody.innerHTML = rows.map(v => `
    <tr>
      <td>${v.originalName}</td><td>${v.client || "—"}</td><td>${v.platform}</td>
      <td><span class="badge ${VIDEO_STATUS_CLASS[v.status]}">${VIDEO_STATUS_LABEL[v.status]}</span></td>
      <td>${new Date(v.createdAt).toLocaleDateString("fr-FR")}</td>
    </tr>
  `).join("");
}

async function loadCommissions() {

  const data = await apiCommissions();
  if (!data) { window.location.href = "index.html"; return; }

  document.getElementById("kpi-pending").textContent = "$" + data.totals.pending.toLocaleString("en-US");
  document.getElementById("kpi-due").textContent = "$" + data.totals.due.toLocaleString("en-US");
  document.getElementById("kpi-paid").textContent = "$" + data.totals.paidOut.toLocaleString("en-US");

  const tbody = document.getElementById("commission-rows");
  if (data.rows.length === 0) {
    document.getElementById("empty-state").style.display = "block";
    return;
  }

  tbody.innerHTML = data.rows.map(r => `
    <tr>
      <td>${r.client}</td>
      <td>${r.invoiceCode}</td>
      <td>${r.invoiceAmount} ${r.currency}</td>
      <td>${r.rate}%</td>
      <td style="font-weight:700; color:var(--gold);">$${r.commission}</td>
      <td><span class="badge ${STATUS_CLASS[r.status]}">${STATUS_LABEL[r.status]}</span></td>
    </tr>
  `).join("");
}

const MISSION_STATUS_LABEL = { assignee: "Assignée", livre: "Livrée", valide: "Validée", paye: "Payée" };
const MISSION_STATUS_CLASS = { assignee: "", livre: "pending", valide: "ok", paye: "ok" };
const TIER_THRESHOLD = 50;

async function loadMissions(me) {
  const el = document.getElementById("view-missions");
  const progress = Math.min(100, Math.round(((me.points || 0) / TIER_THRESHOLD) * 100));

  el.innerHTML = `
    <div class="topbar"><h1>Mes missions</h1></div>

    <div class="card" style="margin-bottom:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <div><strong>${me.tier}</strong> — ${me.points} points</div>
        ${me.tier !== "Créateur Élite" ? `<div style="color:var(--text-muted); font-size:12.5px;">${TIER_THRESHOLD - (me.points||0)} pts avant Créateur Élite</div>` : `<div style="color:var(--gold); font-size:12.5px;">🏆 Palier maximum atteint</div>`}
      </div>
      <div class="progress-track"><div class="progress-fill auto" style="width:${progress}%"></div></div>
      <p style="color:var(--text-muted); font-size:12.5px; margin-top:10px;">Chaque mission livrée et validée par l'agence rapporte +10 points. Créateur Élite débloque l'accès prioritaire aux meilleurs briefs.</p>
    </div>

    <div class="card" style="padding:0; overflow:hidden;">
      <table>
        <thead><tr><th>Client</th><th>Type</th><th>Description</th><th>Montant</th><th>Statut</th></tr></thead>
        <tbody id="my-missions-rows"></tbody>
      </table>
    </div>
    <div class="empty" id="my-missions-empty" style="display:none;">Aucune mission assignée pour l'instant.</div>
  `;

  try {
    const res = await fetch(`${API}/my-missions`, { credentials: "include" });
    const rows = res.ok ? await res.json() : [];
    if (rows.length === 0) {
      document.getElementById("my-missions-empty").style.display = "block";
      return;
    }
    document.getElementById("my-missions-rows").innerHTML = rows.map(m => `
      <tr>
        <td>${m.client}</td>
        <td>${m.type}</td>
        <td style="max-width:260px;">${m.description || "—"}</td>
        <td>$${m.agreedAmount}</td>
        <td><span class="badge ${MISSION_STATUS_CLASS[m.status]}">${MISSION_STATUS_LABEL[m.status]}</span></td>
      </tr>
    `).join("");
  } catch (err) {
    document.getElementById("my-missions-empty").style.display = "block";
  }
}

// Auto-detect which page loaded this shared file — avoids inline <script> tags,
// which a strict Content-Security-Policy (script-src 'self') blocks by design.
document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("login-form")) initPartnerLogin();
  else if (document.getElementById("commission-rows")) initPartnerDashboard();
});
