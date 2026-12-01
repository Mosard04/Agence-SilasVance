// Capture d'e-mail "être notifié à la sortie du premier classement" — réutilise
// l'infrastructure de leads déjà existante (routes/leads.js), zéro nouvelle
// dépendance technique (voir TODO_ECOSYSTEM.md, "Baromètre Digital Haïti").
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("baro-notify");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("baro-submit");
    const msg = document.getElementById("baro-msg");
    msg.style.display = "none";
    btn.disabled = true;

    const payload = {
      name: document.getElementById("baro-name").value,
      email: document.getElementById("baro-email").value,
      branch: "marketing",
      message: "Souhaite être notifié(e) à la sortie du premier classement du Baromètre Digital Haïti.",
      website: document.getElementById("baro-website").value,
    };

    try {
      const res = await fetch("/api/leads", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      msg.style.display = "block";
      if (res.ok) {
        msg.style.color = "var(--ok, #3ddc97)";
        msg.textContent = "Merci — on vous notifie dès que le premier classement sort.";
        form.reset();
      } else {
        msg.style.color = "#ff6161";
        msg.textContent = "Une erreur est survenue — vérifie ton e-mail et réessaie.";
      }
    } catch {
      msg.style.display = "block";
      msg.style.color = "#ff6161";
      msg.textContent = "Une erreur est survenue — réessaie dans un instant.";
    } finally {
      btn.disabled = false;
    }
  });
});
