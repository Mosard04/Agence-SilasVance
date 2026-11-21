document.addEventListener("DOMContentLoaded", () => {
  const messagesEl = document.getElementById("cg-messages");
  const formEl = document.getElementById("cg-form");
  const inputEl = document.getElementById("cg-input");
  const statusEl = document.getElementById("cg-status");
  if (!messagesEl || !formEl) return;

  let sessionId = null;
  let completed = false;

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

  async function start() {
    try {
      const res = await fetch("/api/creator-gatekeeper/start", { method: "POST", credentials: "include" });
      const data = await res.json();
      sessionId = data.sessionId;
      statusEl.textContent = "● En ligne";
      statusEl.style.color = "var(--ok)";
      bubble(data.reply, "bot");
    } catch (e) {
      statusEl.textContent = "● Hors ligne";
      statusEl.style.color = "var(--text-muted)";
      bubble("Impossible de contacter l'agent pour le moment. Réessaie dans un instant.", "bot");
    }
  }

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = inputEl.value.trim();
    if (!text || !sessionId || completed) return;
    inputEl.value = "";
    bubble(text, "user");
    const typing = typingIndicator();

    try {
      const res = await fetch("/api/creator-gatekeeper/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      if (data.completed) {
        completed = true;
        statusEl.textContent = "● Entretien terminé";
        statusEl.style.color = "var(--gold)";
        inputEl.disabled = true;
      }
    } catch (e) {
      typing.remove();
      bubble("Connexion perdue — réessaie dans un instant.", "bot");
    }
  });

  start();
});
