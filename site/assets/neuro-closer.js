document.addEventListener("DOMContentLoaded", () => {
  const messagesEl = document.getElementById("nc-messages");
  const formEl = document.getElementById("nc-form");
  const inputEl = document.getElementById("nc-input");
  const statusEl = document.getElementById("nc-status");
  if (!messagesEl || !formEl) return;

  // Bug corrigé : ce script n'envoyait jamais le jeton anti-CSRF (voir
  // site/assets/devis.js pour le même motif déjà appliqué ailleurs) — chaque
  // POST vers /api/neuro-closer/* échouait donc en 403 pour n'importe quel
  // visiteur, silencieusement (la bulle du bot restait juste vide).
  function csrfToken() {
    const m = document.cookie.match(/(?:^|; )csrf_token=([^;]*)/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  let sessionId = null;
  let qualifiedPanelShown = false;

  function bubble(text, who) {
    const row = document.createElement("div");
    row.style.display = "flex";
    row.style.justifyContent = who === "user" ? "flex-end" : "flex-start";
    const b = document.createElement("div");
    b.style.maxWidth = "80%";
    b.style.padding = "9px 13px";
    b.style.borderRadius = "14px";
    b.style.fontSize = "14px";
    b.style.lineHeight = "1.4";
    b.style.whiteSpace = "pre-wrap";
    if (who === "user") {
      b.style.background = "var(--gold)";
      b.style.color = "#241a05";
      b.style.borderBottomRightRadius = "4px";
    } else {
      b.style.background = "var(--surface-2)";
      b.style.color = "var(--text)";
      b.style.border = "1px solid var(--line)";
      b.style.borderBottomLeftRadius = "4px";
    }
    b.textContent = text;
    row.appendChild(b);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function typingIndicator() {
    return bubble("···", "bot");
  }

  // Panneau affiché une seule fois, dès que le prospect est qualifié : un vrai
  // lien PDF (généré depuis ses données réelles) + de vrais créneaux disponibles
  // (pas juste "on vous recontacte") — réservation gérée par le serveur, pas par ce script.
  async function showQualifiedPanel() {
    if (qualifiedPanelShown || !sessionId) return;
    qualifiedPanelShown = true;

    const wrap = document.createElement("div");
    wrap.style.cssText = "background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:14px;margin-top:4px;";
    wrap.innerHTML = `
      <a href="/api/neuro-closer/${sessionId}/diagnostic.pdf" target="_blank"
         style="display:inline-block;background:var(--gold);color:#241a05;font-weight:600;font-size:13.5px;padding:9px 16px;border-radius:999px;text-decoration:none;">
        📄 Télécharger mon diagnostic PDF
      </a>
      <div id="nc-slots" style="margin-top:12px; font-size:13.5px; color:var(--text-muted);">Chargement des créneaux disponibles…</div>
    `;
    messagesEl.appendChild(wrap);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    try {
      const res = await fetch(`/api/neuro-closer/${sessionId}/slots`, { credentials: "include" });
      const data = await res.json();
      const slotsEl = wrap.querySelector("#nc-slots");
      if (!data.slots || data.slots.length === 0) {
        slotsEl.textContent = "Aucun créneau ouvert pour le moment — notre équipe vous recontacte directement.";
        return;
      }
      slotsEl.innerHTML = "<div style='margin-bottom:6px;'>Choisis un créneau pour un appel de 15 minutes :</div>" +
        data.slots.map(s => `<button data-slot="${s.id}" style="display:block;width:100%;text-align:left;background:var(--surface);border:1px solid var(--line);color:var(--text);padding:8px 12px;border-radius:8px;margin-top:6px;cursor:pointer;font-size:13.5px;">${new Date(s.starts_at).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</button>`).join("");
      slotsEl.querySelectorAll("[data-slot]").forEach(btn => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          btn.textContent = "Réservation…";
          try {
            const bookRes = await fetch(`/api/neuro-closer/${sessionId}/book`, {
              method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() }, credentials: "include",
              body: JSON.stringify({ slotId: Number(btn.dataset.slot) }),
            });
            const bookData = await bookRes.json();
            if (!bookRes.ok) {
              btn.disabled = false;
              btn.textContent = bookData.message || "Ce créneau n'est plus disponible.";
              return;
            }
            slotsEl.innerHTML = `<div style="color:var(--ok);">✓ Rendez-vous confirmé le ${new Date(bookData.slot.starts_at).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.</div>`;
          } catch (e) {
            btn.disabled = false;
            btn.textContent = "Erreur — réessaie.";
          }
        });
      });
    } catch (e) {
      wrap.querySelector("#nc-slots").textContent = "Impossible de charger les créneaux pour le moment.";
    }
  }

  // Diagnostic Central (page d'accueil) : au lieu d'un second agent de
  // qualification séparé (voir MODELE_TARIFAIRE_15_MODELES.md, section 4,
  // Option B retenue), les 4 boutons de la page d'accueil redirigent ici avec
  // ?intent=... — ce script envoie le premier message à la place du visiteur,
  // dans la même conversation Neuro-Closer que celle utilisée partout ailleurs.
  const INTENT_MESSAGES = {
    marketing: "Je veux attirer plus de clients.",
    recrutement: "Je veux recruter de meilleurs employés.",
    automatisation: "Je veux automatiser mes messages et mon CRM avec l'IA.",
    dev: "Je veux créer un site, une boutique en ligne ou une application.",
  };

  async function sendMessageProgrammatically(text) {
    bubble(text, "user");
    const typing = typingIndicator();
    try {
      const res = await fetch("/api/neuro-closer/message", {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() }, credentials: "include",
        body: JSON.stringify({ sessionId, message: text }),
      });
      const data = await res.json();
      typing.remove();
      bubble(data.reply || "Une erreur est survenue, réessaie.", "bot");
    } catch (e) {
      typing.remove();
      bubble("Connexion perdue — réessaie dans un instant.", "bot");
    }
  }

  async function start() {
    try {
      const res = await fetch("/api/neuro-closer/start", { method: "POST", headers: { "X-CSRF-Token": csrfToken() }, credentials: "include" });
      const data = await res.json();
      sessionId = data.sessionId;
      statusEl.textContent = "● En ligne";
      statusEl.style.color = "var(--ok)";
      bubble(data.reply, "bot");

      const intent = new URLSearchParams(location.search).get("intent");
      if (intent && INTENT_MESSAGES[intent]) await sendMessageProgrammatically(INTENT_MESSAGES[intent]);
    } catch (e) {
      statusEl.textContent = "● Hors ligne";
      statusEl.style.color = "var(--text-muted)";
      bubble("Impossible de contacter l'agent pour le moment. Réessaie dans un instant.", "bot");
    }
  }

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = inputEl.value.trim();
    if (!text || !sessionId) return;
    inputEl.value = "";
    bubble(text, "user");
    const typing = typingIndicator();

    try {
      const res = await fetch("/api/neuro-closer/message", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        credentials: "include",
        body: JSON.stringify({ sessionId, message: text }),
      });
      const data = await res.json();
      typing.remove();
      if (!res.ok) {
        bubble(data.reply || "Une erreur est survenue, réessaie.", "bot");
        return;
      }
      bubble(data.reply, "bot");
      if (data.qualified) {
        statusEl.textContent = "● Prospect qualifié";
        statusEl.style.color = "var(--gold)";
        showQualifiedPanel();
      }
    } catch (e) {
      typing.remove();
      bubble("Connexion perdue — réessaie dans un instant.", "bot");
    }
  });

  start();
});
