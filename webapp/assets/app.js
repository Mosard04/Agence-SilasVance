/* ============================================================
   REAL API CLIENT (auth + data now come from the Express/SQLite
   backend in /server — nothing here is hardcoded anymore)
   ============================================================ */
const API = "/api";

// PWA : enregistre le service worker (coquille hors-ligne, installable) — ne
// bloque jamais le chargement de l'app si ça échoue (navigateur trop ancien,
// contexte non sécurisé...), juste une amélioration progressive.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/app/sw.js").catch(() => {});
  });
}

async function apiLogin(email, password) {
  return fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
}
async function apiLogout() {
  await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" });
  window.location.href = "index.html";
}
async function apiMe() {
  const res = await fetch(`${API}/auth/me`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}
async function apiPortalData() {
  const res = await fetch(`${API}/portal/data`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}

let DATA = null; // populated from the API after login, replaces the old MOCK object

/* ============================================================
   I18N — APP (unchanged: language is just a UI preference,
   not sensitive, so localStorage is fine here)
   ============================================================ */
const APP_I18N = {
fr:{
  "login.title":"Espace Client","login.sub":"Connectez-vous pour suivre vos projets en temps réel.",
  "login.email":"Adresse e-mail","login.password":"Mot de passe","login.submit":"Se connecter",
  "login.demo":"Démo : client@demo.com / demo123","login.error":"Identifiants incorrects. Essayez les identifiants de démo ci-dessous.",
  "nav.dashboard":"Tableau de bord","nav.projects":"Projets","nav.calendar":"Calendrier Marketing","nav.chatbot":"Assistant IA","nav.invoices":"Facturation","nav.support":"Support",
  "topbar.active":"Compte actif","topbar.suspended":"Compte suspendu",
  "dash.title":"Tableau de bord","dash.kpi.projects":"Projets en cours","dash.kpi.progress":"Avancement moyen","dash.kpi.messages":"Messages traités (30j)","dash.kpi.invoices":"Factures en attente",
  "dash.recent":"Activité récente projets",
  "proj.title":"Vos projets","proj.progress":"Avancement",
  "cal.title":"Calendrier de publication",
  "bot.title":"Assistant IA — WhatsApp","bot.stats.handled":"Messages traités","bot.stats.reply":"Temps de réponse moyen","bot.stats.satisfaction":"Satisfaction client","bot.flow.title":"Arborescence de conversation configurée",
  "bot.flow.1.t":"Accueil & qualification","bot.flow.1.d":"L'assistant identifie la langue (créole/français) et le besoin du client.",
  "bot.flow.2.t":"Prise de commande","bot.flow.2.d":"Collecte produit, quantité, adresse et mode de paiement.",
  "bot.flow.3.t":"Confirmation & enregistrement","bot.flow.3.d":"Récapitulatif envoyé au client, fiche créée automatiquement dans le CRM.",
  "bot.flow.4.t":"Escalade humaine si besoin","bot.flow.4.d":"Bascule automatique vers votre équipe pour toute demande hors-cadre.",
  "inv.title":"Facturation","inv.col.id":"Facture","inv.col.amount":"Montant","inv.col.status":"Statut","inv.col.due":"Échéance","inv.col.action":"Action","inv.download":"Télécharger PDF",
  "inv.ledger.title":"Grand livre transparent","inv.ledger.desc":"Sur tout ce qui a été ventilé, voici ce qui est allé directement dans vos campagnes publicitaires (budget pub) et ce qui correspond à la gestion Zile Group (honoraires).",
  "inv.ledger.adBudget":"Budget publicitaire (cumul)","inv.ledger.agencyFee":"Honoraires agence (cumul)","inv.ledger.realSpend":"Dépense réelle vérifiée (Meta Ads, 90 derniers jours)",
  "inv.col.breakdown":"Ventilation","inv.breakdown.ad":"Pub","inv.breakdown.fee":"Honoraires","inv.breakdown.none":"—",
  "status.paid":"Payée","status.pending":"En attente","status.late":"En retard","status.done":"Fait","status.review":"En révision","status.todo":"À faire",
  "status.in_progress":"En cours","status.delivered":"Livré",
  "sup.title":"Support","sup.whatsapp":"Discuter sur WhatsApp","sup.email":"Envoyer un e-mail","sup.whatsapp.d":"Réponse sous 2 minutes en heures ouvrées.","sup.email.d":"Réponse sous 24h.",
  "logout":"Se déconnecter","loading":"Chargement de vos données...",
},
en:{
  "login.title":"Client Portal","login.sub":"Log in to track your projects in real time.",
  "login.email":"Email address","login.password":"Password","login.submit":"Log in",
  "login.demo":"Demo: client@demo.com / demo123","login.error":"Incorrect credentials. Try the demo credentials below.",
  "nav.dashboard":"Dashboard","nav.projects":"Projects","nav.calendar":"Marketing Calendar","nav.chatbot":"AI Assistant","nav.invoices":"Billing","nav.support":"Support",
  "topbar.active":"Account active","topbar.suspended":"Account suspended",
  "dash.title":"Dashboard","dash.kpi.projects":"Active projects","dash.kpi.progress":"Average progress","dash.kpi.messages":"Messages handled (30d)","dash.kpi.invoices":"Pending invoices",
  "dash.recent":"Recent project activity",
  "proj.title":"Your projects","proj.progress":"Progress",
  "cal.title":"Publishing calendar",
  "bot.title":"AI Assistant — WhatsApp","bot.stats.handled":"Messages handled","bot.stats.reply":"Average reply time","bot.stats.satisfaction":"Customer satisfaction","bot.flow.title":"Configured conversation flow",
  "bot.flow.1.t":"Welcome & qualification","bot.flow.1.d":"The assistant detects the language (Creole/French) and the customer's need.",
  "bot.flow.2.t":"Order taking","bot.flow.2.d":"Collects product, quantity, address and payment method.",
  "bot.flow.3.t":"Confirmation & logging","bot.flow.3.d":"Summary sent to the customer, record automatically created in the CRM.",
  "bot.flow.4.t":"Human hand-off if needed","bot.flow.4.d":"Automatic hand-off to your team for anything outside the standard flow.",
  "inv.title":"Billing","inv.col.id":"Invoice","inv.col.amount":"Amount","inv.col.status":"Status","inv.col.due":"Due date","inv.col.action":"Action","inv.download":"Download PDF",
  "inv.ledger.title":"Transparent ledger","inv.ledger.desc":"Across everything that has been broken down, here is what went straight into your ad campaigns (ad budget) and what is Zile Group's management fee (agency fee).",
  "inv.ledger.adBudget":"Ad budget (total)","inv.ledger.agencyFee":"Agency fee (total)","inv.ledger.realSpend":"Verified real spend (Meta Ads, last 90 days)",
  "inv.col.breakdown":"Breakdown","inv.breakdown.ad":"Ads","inv.breakdown.fee":"Fee","inv.breakdown.none":"—",
  "status.paid":"Paid","status.pending":"Pending","status.late":"Overdue","status.done":"Done","status.review":"In review","status.todo":"To do",
  "status.in_progress":"In progress","status.delivered":"Delivered",
  "sup.title":"Support","sup.whatsapp":"Chat on WhatsApp","sup.email":"Send an email","sup.whatsapp.d":"Reply within 2 minutes during business hours.","sup.email.d":"Reply within 24h.",
  "logout":"Log out","loading":"Loading your data...",
},
es:{
  "login.title":"Portal del Cliente","login.sub":"Inicia sesión para seguir tus proyectos en tiempo real.",
  "login.email":"Correo electrónico","login.password":"Contraseña","login.submit":"Iniciar sesión",
  "login.demo":"Demo: client@demo.com / demo123","login.error":"Credenciales incorrectas. Prueba las credenciales de demo abajo.",
  "nav.dashboard":"Panel","nav.projects":"Proyectos","nav.calendar":"Calendario de Marketing","nav.chatbot":"Asistente de IA","nav.invoices":"Facturación","nav.support":"Soporte",
  "topbar.active":"Cuenta activa","topbar.suspended":"Cuenta suspendida",
  "dash.title":"Panel","dash.kpi.projects":"Proyectos activos","dash.kpi.progress":"Avance promedio","dash.kpi.messages":"Mensajes gestionados (30d)","dash.kpi.invoices":"Facturas pendientes",
  "dash.recent":"Actividad reciente de proyectos",
  "proj.title":"Tus proyectos","proj.progress":"Avance",
  "cal.title":"Calendario de publicación",
  "bot.title":"Asistente de IA — WhatsApp","bot.stats.handled":"Mensajes gestionados","bot.stats.reply":"Tiempo de respuesta promedio","bot.stats.satisfaction":"Satisfacción del cliente","bot.flow.title":"Flujo de conversación configurado",
  "bot.flow.1.t":"Bienvenida y calificación","bot.flow.1.d":"El asistente detecta el idioma (creole/francés) y la necesidad del cliente.",
  "bot.flow.2.t":"Toma de pedido","bot.flow.2.d":"Recopila producto, cantidad, dirección y método de pago.",
  "bot.flow.3.t":"Confirmación y registro","bot.flow.3.d":"Resumen enviado al cliente, ficha creada automáticamente en el CRM.",
  "bot.flow.4.t":"Transferencia a humano si es necesario","bot.flow.4.d":"Transferencia automática a tu equipo para cualquier solicitud fuera del flujo estándar.",
  "inv.title":"Facturación","inv.col.id":"Factura","inv.col.amount":"Monto","inv.col.status":"Estado","inv.col.due":"Vencimiento","inv.col.action":"Acción","inv.download":"Descargar PDF",
  "inv.ledger.title":"Libro mayor transparente","inv.ledger.desc":"De todo lo desglosado, esto es lo que fue directamente a tus campañas publicitarias (presupuesto publicitario) y lo que corresponde a la gestión de Zile Group (honorarios).",
  "inv.ledger.adBudget":"Presupuesto publicitario (total)","inv.ledger.agencyFee":"Honorarios de agencia (total)","inv.ledger.realSpend":"Gasto real verificado (Meta Ads, últimos 90 días)",
  "inv.col.breakdown":"Desglose","inv.breakdown.ad":"Pub","inv.breakdown.fee":"Honorarios","inv.breakdown.none":"—",
  "status.paid":"Pagada","status.pending":"Pendiente","status.late":"Atrasada","status.done":"Hecho","status.review":"En revisión","status.todo":"Por hacer",
  "status.in_progress":"En curso","status.delivered":"Entregado",
  "sup.title":"Soporte","sup.whatsapp":"Chatear por WhatsApp","sup.email":"Enviar un correo","sup.whatsapp.d":"Respuesta en 2 minutos en horario laboral.","sup.email.d":"Respuesta en 24h.",
  "logout":"Cerrar sesión","loading":"Cargando tus datos...",
}
};

function getAppLang(){ return localStorage.getItem("app-lang") || "fr"; }
function setAppLang(lang, skipRender){
  localStorage.setItem("app-lang", lang);
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el=>{
    const key = el.getAttribute("data-i18n");
    const val = APP_I18N[lang][key];
    if(val !== undefined) el.textContent = val;
  });
  document.querySelectorAll("[data-lang]").forEach(b=>{
    b.classList.toggle("active", b.dataset.lang === lang);
  });
  if(!skipRender && DATA) renderAll();
}
function t(key){ return APP_I18N[getAppLang()][key] || key; }

/* ============================================================
   LOGIN PAGE
   ============================================================ */
async function initLoginPage(){
  document.querySelectorAll(".login-lang [data-lang]").forEach(btn=>{
    btn.addEventListener("click", ()=> setAppLang(btn.dataset.lang, true));
  });
  setAppLang(getAppLang(), true);

  // If a valid session cookie already exists server-side, skip straight to the app.
  const me = await apiMe();
  if(me){ window.location.href = "app.html"; return; }

  const form = document.getElementById("login-form");
  const errorEl = document.getElementById("login-error");
  form.addEventListener("submit", async (e)=>{
    e.preventDefault();
    errorEl.style.display = "none";
    const email = document.getElementById("login-email").value;
    const pass = document.getElementById("login-password").value;
    const res = await apiLogin(email, pass);
    if(res.ok){
      window.location.href = "app.html";
    } else {
      errorEl.style.display = "block";
    }
  });

  document.getElementById("fill-demo").addEventListener("click", ()=>{
    document.getElementById("login-email").value = "client@demo.com";
    document.getElementById("login-password").value = "demo123";
  });
}

/* ============================================================
   APP PAGE
   ============================================================ */
async function initAppPage(){
  document.querySelectorAll(".app-lang [data-lang]").forEach(btn=>{
    btn.addEventListener("click", ()=> setAppLang(btn.dataset.lang));
  });
  document.getElementById("logout-btn").addEventListener("click", apiLogout);

  document.querySelectorAll(".nav-item").forEach(item=>{
    item.addEventListener("click", ()=>{
      document.querySelectorAll(".nav-item").forEach(i=>i.classList.remove("active"));
      item.classList.add("active");
      document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
      document.getElementById("view-"+item.dataset.view).classList.add("active");
    });
  });

  // Real server-side session check — no session cookie/JWT, no access.
  const me = await apiMe();
  if(!me){ window.location.href = "index.html"; return; }

  document.getElementById("user-name").textContent = me.name;
  document.getElementById("user-initial").textContent = me.name.charAt(0);

  const portal = await apiPortalData();
  if(!portal){ window.location.href = "index.html"; return; }
  DATA = portal;

  setAppLang(getAppLang(), true);
  renderAll();
}

function statusBadge(status){
  const cls = {paid:"ok",done:"ok",delivered:"ok",pending:"pending",review:"pending",in_progress:"pending",todo:"",late:"late"}[status] || "";
  return `<span class="badge ${cls}">${t("status."+status)}</span>`;
}

function renderAll(){
  if(!DATA) return;
  renderDashboard();
  renderProjects();
  renderCalendar();
  renderChatbot();
  renderInvoices();
}

function renderDashboard(){
  const el = document.getElementById("view-dashboard");
  const { client, projects, chatbotStats, invoices } = DATA;
  const avgProgress = projects.length ? Math.round(projects.reduce((a,p)=>a+p.progress,0)/projects.length) : 0;
  const pendingInv = invoices.filter(i=>i.status!=="paid").length;
  el.innerHTML = `
    <div class="topbar">
      <h1>${t("dash.title")}</h1>
      <span class="topbar status-badge ${client.status==='active'?'':'suspended'}">
        ${client.status==='active' ? t("topbar.active") : t("topbar.suspended")}
      </span>
    </div>
    <div class="kpi-row">
      <div class="kpi mkt"><div class="label">${t("dash.kpi.projects")}</div><div class="value">${projects.length}</div></div>
      <div class="kpi auto"><div class="label">${t("dash.kpi.progress")}</div><div class="value">${avgProgress}%</div></div>
      <div class="kpi gold"><div class="label">${t("dash.kpi.messages")}</div><div class="value">${chatbotStats.handled}</div></div>
      <div class="kpi"><div class="label">${t("dash.kpi.invoices")}</div><div class="value">${pendingInv}</div></div>
    </div>
    <h3 style="margin-bottom:14px;">${t("dash.recent")}</h3>
    ${projects.map(p=>`
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div>
            <span class="badge ${p.branch}">${p.branch}</span>
            <h3 style="margin-top:8px;">${p.name}</h3>
          </div>
          ${statusBadge(p.status)}
        </div>
        <div class="progress-track"><div class="progress-fill ${p.branch}" style="width:${p.progress}%"></div></div>
      </div>
    `).join("")}
  `;
}

function renderProjects(){
  const el = document.getElementById("view-projects");
  el.innerHTML = `
    <div class="topbar"><h1>${t("proj.title")}</h1></div>
    ${DATA.projects.map(p=>`
      <div class="card">
        <span class="badge ${p.branch}">${p.branch}</span>
        <h3 style="margin-top:8px;">${p.name}</h3>
        <div class="meta">${t("proj.progress")}: ${p.progress}%</div>
        <div class="progress-track"><div class="progress-fill ${p.branch}" style="width:${p.progress}%"></div></div>
        <ul class="deliv-list">
          ${p.deliverables.map(d=>`<li><span>${d.name}</span>${statusBadge(d.status)}</li>`).join("")}
        </ul>
      </div>
    `).join("")}
  `;
}

function renderCalendar(){
  const el = document.getElementById("view-calendar");
  el.innerHTML = `
    <div class="topbar"><h1>${t("cal.title")}</h1></div>
    <div class="cal-grid">
      ${DATA.calendar.map(c=>`
        <div class="cal-item">
          <div class="cal-date">${c.date}</div>
          <div style="flex:1;">${c.content}</div>
          <span class="badge ${c.status==='scheduled'?'ok':'pending'}">${c.status}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function renderChatbot(){
  const el = document.getElementById("view-chatbot");
  const s = DATA.chatbotStats;
  el.innerHTML = `
    <div class="topbar"><h1>${t("bot.title")}</h1></div>
    <div class="kpi-row" style="grid-template-columns:repeat(3,1fr);">
      <div class="kpi auto"><div class="label">${t("bot.stats.handled")}</div><div class="value">${s.handled}</div></div>
      <div class="kpi auto"><div class="label">${t("bot.stats.reply")}</div><div class="value">${s.avgReply}</div></div>
      <div class="kpi auto"><div class="label">${t("bot.stats.satisfaction")}</div><div class="value">${s.satisfaction}</div></div>
    </div>
    <div class="card">
      <h3>${t("bot.flow.title")}</h3>
      <div class="flow-map" style="margin-top:16px;">
        <div class="flow-node"><div class="flow-dot">1</div><div class="flow-body"><h4>${t("bot.flow.1.t")}</h4><p>${t("bot.flow.1.d")}</p></div></div>
        <div class="flow-node"><div class="flow-dot">2</div><div class="flow-body"><h4>${t("bot.flow.2.t")}</h4><p>${t("bot.flow.2.d")}</p></div></div>
        <div class="flow-node"><div class="flow-dot">3</div><div class="flow-body"><h4>${t("bot.flow.3.t")}</h4><p>${t("bot.flow.3.d")}</p></div></div>
        <div class="flow-node"><div class="flow-dot">4</div><div class="flow-body"><h4>${t("bot.flow.4.t")}</h4><p>${t("bot.flow.4.d")}</p></div></div>
      </div>
    </div>
  `;
}

// Bannière de retour après un aller-retour Stripe/PayPal/MonCash (?payment=...
// dans l'URL) — le statut réel de la facture vient de toute façon de DATA.invoices
// (déjà à jour côté serveur au moment du retour), cette bannière n'est qu'une
// confirmation visuelle, jamais la source de vérité du paiement.
function paymentReturnBanner(){
  const params = new URLSearchParams(location.search);
  const payment = params.get("payment");
  if (!payment) return "";
  const msg = {
    success: "Paiement reçu — merci ! La facture est maintenant marquée payée.",
    cancelled: "Paiement annulé — la facture reste en attente, réessaie quand tu veux.",
    failed: "Le paiement n'a pas pu être confirmé — réessaie, ou contacte-nous si le problème persiste.",
    unknown: "Impossible de confirmer ce paiement — vérifie le statut de la facture ci-dessous.",
  }[payment];
  if (!msg) return "";
  const ok = payment === "success";
  return `<div class="card" style="border-color:${ok ? "var(--ok)" : "var(--danger)"}; margin-bottom:16px;"><p style="font-size:14px;">${msg}</p></div>`;
}

const PAYMENT_PROVIDER_LABEL = { stripe: "Carte bancaire", paypal: "PayPal", moncash: "MonCash", natcash: "Natcash" };

// Bannière de retour après un aller-retour de recharge de portefeuille
// (?wallet=... dans l'URL) — même principe que paymentReturnBanner ci-dessus :
// purement visuel, DATA.wallet.balanceUsd (déjà à jour côté serveur) reste la
// seule source de vérité du solde réel.
function walletReturnBanner(){
  const params = new URLSearchParams(location.search);
  const wallet = params.get("wallet");
  if (!wallet) return "";
  const msg = {
    success: "Recharge reçue — ton solde (avec le bonus de 15%) est à jour ci-dessous.",
    cancelled: "Recharge annulée — aucun montant n'a été débité.",
    failed: "La recharge n'a pas pu être confirmée — réessaie, ou contacte-nous si le problème persiste.",
    unknown: "Impossible de confirmer cette recharge — vérifie ton solde ci-dessous.",
  }[wallet];
  if (!msg) return "";
  const ok = wallet === "success";
  return `<div class="card" style="border-color:${ok ? "var(--ok)" : "var(--danger)"}; margin-bottom:16px;"><p style="font-size:14px;">${msg}</p></div>`;
}

function walletCard(){
  const providers = DATA.paymentProviders || {};
  const w = DATA.wallet || { balanceUsd: 0, bonusRate: 0.15 };
  const bonusPct = Math.round(w.bonusRate * 100);
  const btn = (p) => providers[p]
    ? `<button class="dl-btn" style="margin:4px 6px 0 0;" data-topup-provider="${p}">${PAYMENT_PROVIDER_LABEL[p]}</button>` : "";
  return `
    <div class="card">
      <h3 style="margin-bottom:6px;">Portefeuille Zile Group</h3>
      <p class="meta" style="margin-bottom:10px;">Recharge ton solde via n'importe quel moyen de paiement actif ci-dessous et reçois <strong>+${bonusPct}% de pouvoir d'achat offert</strong>. Utilise ensuite ce solde pour payer tes prochaines factures en un clic.</p>
      <div class="kpi-row" style="grid-template-columns:1fr;"><div class="kpi gold"><div class="label">Solde disponible</div><div class="value">$${w.balanceUsd.toFixed(2)}</div></div></div>
      <div class="field" style="margin-top:14px; max-width:220px;"><label>Montant à recharger ($)</label><input id="wallet-topup-amount" type="number" min="5" step="1" value="20"></div>
      <div>${btn("stripe")}${btn("paypal")}${btn("moncash")}${btn("natcash")}</div>
      <p class="form-msg" id="wallet-topup-msg"></p>
    </div>
  `;
}

function renderInvoices(){
  const el = document.getElementById("view-invoices");
  const ledger = DATA.ledger || { totalAdBudget: 0, totalAgencyFee: 0, realAdSpend90d: null };
  const hasLedgerData = ledger.totalAdBudget > 0 || ledger.totalAgencyFee > 0;
  const providers = DATA.paymentProviders || { stripe: false, paypal: false, moncash: false, natcash: false };
  el.innerHTML = `
    <div class="topbar"><h1>${t("inv.title")}</h1></div>
    ${paymentReturnBanner()}
    ${walletReturnBanner()}
    ${walletCard()}
    ${hasLedgerData ? `
      <div class="card">
        <h3 style="margin-bottom:6px;">${t("inv.ledger.title")}</h3>
        <p class="meta" style="margin-bottom:14px;">${t("inv.ledger.desc")}</p>
        <div class="kpi-row">
          <div class="kpi mkt"><div class="label">${t("inv.ledger.adBudget")}</div><div class="value">$${ledger.totalAdBudget.toFixed(2)}</div></div>
          <div class="kpi auto"><div class="label">${t("inv.ledger.agencyFee")}</div><div class="value">$${ledger.totalAgencyFee.toFixed(2)}</div></div>
          ${ledger.realAdSpend90d !== null ? `<div class="kpi gold"><div class="label">${t("inv.ledger.realSpend")}</div><div class="value">$${ledger.realAdSpend90d.toFixed(2)}</div></div>` : ""}
        </div>
      </div>
    ` : ""}
    <div class="card" style="padding:0; overflow:hidden;">
      <table>
        <thead><tr>
          <th>${t("inv.col.id")}</th><th>${t("inv.col.amount")}</th><th>${t("inv.col.breakdown")}</th><th>${t("inv.col.status")}</th><th>${t("inv.col.due")}</th><th>${t("inv.col.action")}</th>
        </tr></thead>
        <tbody>
          ${DATA.invoices.map(i=>`
            <tr>
              <td>${i.code}${i.kind === "deposit" ? ` <span class="meta">(Acompte ${i.deposit_pct}%)</span>` : i.kind === "balance" ? ` <span class="meta">(Solde)</span>` : ""}</td>
              <td>${i.amount} ${i.currency}</td>
              <td>${i.ad_budget_usd !== null ? `${t("inv.breakdown.ad")}: $${Number(i.ad_budget_usd).toFixed(2)} · ${t("inv.breakdown.fee")}: $${Number(i.agency_fee_usd).toFixed(2)}` : t("inv.breakdown.none")}</td>
              <td>${statusBadge(i.status)}</td>
              <td>${i.due_date}</td>
              <td style="white-space:nowrap;">
                <a class="dl-btn" href="/api/invoices/${i.id}/pdf">${t("inv.download")}</a>
                ${i.status !== "paid" ? payButtons(i, providers) : ""}
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;

  // Attaché UNE seule fois : ce conteneur n'est jamais recréé (seul son
  // innerHTML est remplacé, y compris lors d'un changement de langue qui
  // rappelle renderAll()) — un ré-attachement à chaque appel dupliquerait le
  // listener et ferait partir plusieurs requêtes de paiement par clic.
  const invoicesView = document.getElementById("view-invoices");
  if (invoicesView.dataset.payListenerAttached) return;
  invoicesView.dataset.payListenerAttached = "1";
  invoicesView.addEventListener("click", async (e) => {
    const topupBtn = e.target.closest("[data-topup-provider]");
    if (topupBtn) {
      topupBtn.disabled = true;
      const provider = topupBtn.dataset.topupProvider;
      const amountUsd = Number(document.getElementById("wallet-topup-amount").value);
      const msg = document.getElementById("wallet-topup-msg");
      msg.style.display = "none";
      try {
        const res = await fetch(`/api/wallet/topup/${provider}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ amountUsd }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.url) { window.location.href = data.url; return; }
        msg.style.display = "block"; msg.className = "form-msg err";
        msg.textContent = data.error === "invalid_amount" ? "Montant minimum : 5 $."
          : data.error === `${provider}_not_configured` ? "Ce moyen de paiement n'est pas encore activé."
          : "Erreur — réessaie dans un instant.";
      } catch { msg.style.display = "block"; msg.className = "form-msg err"; msg.textContent = "Connexion perdue — réessaie."; }
      topupBtn.disabled = false;
      return;
    }

    const btn = e.target.closest("[data-pay-provider]");
    if (!btn) return;
    btn.disabled = true;
    const provider = btn.dataset.payProvider;
    const invoiceId = btn.dataset.payInvoice;
    try {
      const res = await fetch(`/api/invoices/${invoiceId}/pay/${provider}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) { window.location.href = data.url; return; }
      if (res.ok && provider === "wallet") {
        // Paiement immédiat depuis le solde (pas de redirection) — on recharge
        // juste les données du portail pour refléter le nouveau solde/statut.
        const portal = await apiPortalData();
        if (portal) { DATA = portal; renderAll(); }
        return;
      }
      if (data.error === "insufficient_balance") alert("Solde insuffisant.");
      else if (data.error === `${provider}_not_configured`) alert("Ce moyen de paiement n'est pas encore activé.");
      else if (data.error === "payment_provider_error") alert("Le service de paiement a refusé l'opération — contacte-nous si le problème persiste.");
      else alert("Erreur — réessaie dans un instant.");
    } catch { alert("Connexion perdue — réessaie."); }
    btn.disabled = false;
  });
}

function payButtons(invoice, providers){
  const buttons = [];
  const wallet = DATA.wallet;
  if (wallet && invoice.currency === "USD" && wallet.balanceUsd >= Number(invoice.amount)) {
    buttons.push(`<button class="dl-btn" style="margin-left:6px;" data-pay-provider="wallet" data-pay-invoice="${invoice.id}">Payer — Solde ($${wallet.balanceUsd.toFixed(2)})</button>`);
  }
  if (providers.stripe) buttons.push(`<button class="dl-btn" style="margin-left:6px;" data-pay-provider="stripe" data-pay-invoice="${invoice.id}">Payer — ${PAYMENT_PROVIDER_LABEL.stripe}</button>`);
  if (providers.paypal) buttons.push(`<button class="dl-btn" style="margin-left:6px;" data-pay-provider="paypal" data-pay-invoice="${invoice.id}">Payer — PayPal</button>`);
  if (providers.moncash && invoice.currency === "HTG") buttons.push(`<button class="dl-btn" style="margin-left:6px;" data-pay-provider="moncash" data-pay-invoice="${invoice.id}">Payer — MonCash</button>`);
  if (providers.natcash && invoice.currency === "HTG") buttons.push(`<button class="dl-btn" style="margin-left:6px;" data-pay-provider="natcash" data-pay-invoice="${invoice.id}">Payer — Natcash</button>`);
  return buttons.join("");
}

// Auto-detect which page loaded this shared file — avoids inline <script> tags,
// which a strict Content-Security-Policy (script-src 'self') blocks by design.
document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("login-form")) initLoginPage();
  else if (document.getElementById("app-shell")) initAppPage();
});
