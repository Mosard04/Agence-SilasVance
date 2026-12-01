const RES_TYPE_LABEL = { ebook: "Ebook", guide: "Guide", checklist: "Checklist", template: "Modèle" };

document.addEventListener("DOMContentLoaded", async () => {
  const grid = document.getElementById("res-grid");
  const empty = document.getElementById("res-empty");
  if (!grid) return;

  let magnets = [];
  try {
    const res = await fetch("/api/lead-magnets");
    magnets = await res.json();
  } catch { empty.style.display = "block"; empty.textContent = "Erreur de chargement — réessaie dans un instant."; return; }

  if (!magnets.length) { empty.style.display = "block"; return; }

  grid.innerHTML = magnets.map(m => `
    <div class="res-card" data-slug="${m.slug}">
      <span class="type-badge">${RES_TYPE_LABEL[m.type] || m.type}</span>
      <h3>${m.title}</h3>
      <p>${m.description || ""}</p>
      <button type="button" class="dl-btn" data-reveal="${m.slug}">Télécharger gratuitement</button>
      <form class="res-unlock-form" data-form="${m.slug}">
        <input type="text" name="website" style="position:absolute; left:-9999px;" tabindex="-1" autocomplete="off">
        <input type="text" placeholder="Nom complet" data-field="name" required>
        <input type="email" placeholder="E-mail" data-field="email" required>
        <input type="text" placeholder="Entreprise (optionnel)" data-field="company">
        <button type="submit" class="dl-btn">Débloquer le téléchargement</button>
        <p class="res-success"></p>
        <p class="res-error"></p>
      </form>
    </div>
  `).join("");

  grid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-reveal]");
    if (!btn) return;
    const card = btn.closest(".res-card");
    btn.style.display = "none";
    card.querySelector(".res-unlock-form").classList.add("active");
  });

  grid.addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-form]");
    if (!form) return;
    e.preventDefault();
    const slug = form.dataset.form;
    const submitBtn = form.querySelector("button[type=submit]");
    const success = form.querySelector(".res-success");
    const error = form.querySelector(".res-error");
    success.style.display = "none"; error.style.display = "none";
    submitBtn.disabled = true;

    const payload = {
      name: form.querySelector('[data-field="name"]').value,
      email: form.querySelector('[data-field="email"]').value,
      company: form.querySelector('[data-field="company"]').value,
      website: form.querySelector('[name="website"]').value,
    };

    try {
      const res = await fetch(`/api/lead-magnets/${slug}/unlock`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.downloadUrl) {
        form.querySelectorAll("input, button[type=submit]").forEach(el => el.style.display = "none");
        success.style.display = "block";
        success.innerHTML = `Merci ! <a href="${data.downloadUrl}" style="color:var(--gold);">Clique ici pour télécharger</a>.`;
      } else {
        error.style.display = "block";
        error.textContent = data.error === "invalid_email" ? "Adresse e-mail invalide." : "Erreur — vérifie les champs.";
        submitBtn.disabled = false;
      }
    } catch {
      error.style.display = "block"; error.textContent = "Connexion perdue — réessaie.";
      submitBtn.disabled = false;
    }
  });
});
