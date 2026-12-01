(async function () {
  const content = document.getElementById("don-content");
  const params = new URLSearchParams(location.search);
  const slug = params.get("slug");
  const donationStatus = params.get("donation");
  const receiptToken = params.get("receipt");

  if (!slug) { content.innerHTML = `<p>Lien invalide — aucune campagne spécifiée.</p>`; return; }

  let page;
  try {
    const res = await fetch(`/api/donations/pages/${slug}`);
    if (!res.ok) throw new Error();
    page = await res.json();
  } catch {
    content.innerHTML = `<p>Campagne introuvable.</p>`;
    return;
  }

  const banner = {
    success: `<div class="card" style="border-color:var(--ok); margin-bottom:20px;"><p>Merci pour ton don ! ${receiptToken ? `<a href="/api/donations/receipt/${receiptToken}" style="color:var(--gold);">Télécharger le reçu</a>` : ""}</p></div>`,
    cancelled: `<div class="card" style="border-color:var(--danger); margin-bottom:20px;"><p>Don annulé — aucun montant n'a été débité.</p></div>`,
    failed: `<div class="card" style="border-color:var(--danger); margin-bottom:20px;"><p>Le don n'a pas pu être confirmé — réessaie.</p></div>`,
  }[donationStatus] || "";

  let amounts = page.suggested_amounts_usd || [10, 25, 50, 100];
  let selectedAmount = amounts[1] || amounts[0];
  // paymentProviders n'est pas exposé publiquement ailleurs que /api/portal/data
  // (authentifié) — ici on affiche les 4 boutons et le serveur renvoie une
  // erreur claire "_not_configured" si une passerelle n'est pas branchée.

  function render() {
    content.innerHTML = `
      ${banner}
      ${page.cover_image_url ? `<img src="${page.cover_image_url}" alt="${page.title}" style="width:100%; border-radius:var(--radius); margin-bottom:20px;">` : ""}
      <p class="eyebrow">Faire un don</p>
      <h1 style="font-size:clamp(24px,4vw,32px); margin-top:8px;">${page.title}</h1>
      <p style="color:var(--text-muted); margin-top:10px;">${page.description || ""}</p>
      <div class="card" style="margin-top:24px; padding:26px;">
        <label style="font-size:12.5px; color:var(--text-muted);">Montant (USD)</label>
        <div class="amount-grid">
          ${amounts.map(a => `<button type="button" class="amount-btn${Number(a) === selectedAmount ? " active" : ""}" data-amount="${a}">$${a}</button>`).join("")}
        </div>
        <input id="custom-amount" type="number" min="1" placeholder="Autre montant" value="${selectedAmount}" style="width:100%; padding:11px 13px; border-radius:8px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:14px; margin-bottom:16px;">
        <input id="donor-name" placeholder="Nom (optionnel)" style="width:100%; padding:11px 13px; border-radius:8px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:14px; margin-bottom:10px;">
        <input id="donor-email" type="email" placeholder="E-mail (pour le reçu)" required style="width:100%; padding:11px 13px; border-radius:8px; border:1px solid var(--line); background:var(--surface-2); color:var(--text); font-size:14px; margin-bottom:16px;">
        <button class="btn-lg" id="pay-stripe" style="width:100%; border:none; cursor:pointer; background:var(--gold); color:#241a05; margin-bottom:8px;">Payer par carte (Stripe)</button>
        <button class="btn-lg" id="pay-paypal" style="width:100%; border:none; cursor:pointer; background:var(--surface-2); color:var(--text); margin-bottom:8px;">Payer par PayPal</button>
        <button class="btn-lg" id="pay-moncash" style="width:100%; border:none; cursor:pointer; background:var(--surface-2); color:var(--text); margin-bottom:8px;">Payer par MonCash</button>
        <button class="btn-lg" id="pay-natcash" style="width:100%; border:none; cursor:pointer; background:var(--surface-2); color:var(--text);">Payer par Natcash</button>
        <p class="form-msg" id="don-msg"></p>
      </div>
    `;

    content.querySelectorAll("[data-amount]").forEach(btn => {
      btn.addEventListener("click", () => {
        selectedAmount = Number(btn.dataset.amount);
        document.getElementById("custom-amount").value = selectedAmount;
        content.querySelectorAll("[data-amount]").forEach(b => b.classList.toggle("active", b === btn));
      });
    });
    document.getElementById("custom-amount").addEventListener("input", (e) => { selectedAmount = Number(e.target.value); });

    ["stripe", "paypal", "moncash", "natcash"].forEach(provider => {
      document.getElementById(`pay-${provider}`).addEventListener("click", async () => {
        const msg = document.getElementById("don-msg");
        msg.style.display = "none";
        const amountUsd = Number(document.getElementById("custom-amount").value);
        const donorEmail = document.getElementById("donor-email").value;
        if (!amountUsd || amountUsd < 1) { msg.style.display = "block"; msg.className = "form-msg err"; msg.textContent = "Montant minimum : 1 $."; return; }
        try {
          const res = await fetch(`/api/donations/${slug}/pay/${provider}`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amountUsd, donorName: document.getElementById("donor-name").value, donorEmail }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.url) { window.location.href = data.url; return; }
          msg.style.display = "block"; msg.className = "form-msg err";
          msg.textContent = data.error === "invalid_email" ? "E-mail invalide."
            : data.error === `${provider}_not_configured` ? "Ce moyen de paiement n'est pas encore activé."
            : "Erreur — réessaie dans un instant.";
        } catch { msg.style.display = "block"; msg.className = "form-msg err"; msg.textContent = "Connexion perdue."; }
      });
    });
  }
  render();
})();
