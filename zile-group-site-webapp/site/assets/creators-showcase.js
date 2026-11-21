document.addEventListener("DOMContentLoaded", async () => {
  const grid = document.getElementById("creators-grid");
  const empty = document.getElementById("creators-empty");
  try {
    const res = await fetch("/api/creators/showcase");
    const creators = await res.json();
    if (!creators.length) { empty.style.display = "block"; return; }
    grid.innerHTML = creators.map(c => `
      <div class="creator-card">
        <div class="creator-avatar">${c.name.charAt(0)}</div>
        <h3 style="font-size:16px;">${c.name}</h3>
        <p style="color:var(--text-muted); font-size:13px; margin-top:4px;">${c.niche}</p>
        <p style="color:var(--text-muted); font-size:12px; margin-top:2px; font-family:var(--mono);">${(c.followers||0).toLocaleString("en-US")} abonnés</p>
        <span class="verified-badge">✓ ${c.tier}</span>
      </div>
    `).join("");
  } catch (err) {
    empty.style.display = "block";
  }
});
