(async function () {
  const grid = document.getElementById("blog-grid");
  const empty = document.getElementById("blog-empty");
  try {
    const res = await fetch("/api/blog");
    const posts = await res.json();
    if (!posts.length) { empty.style.display = "block"; return; }
    grid.innerHTML = posts.map(p => `
      <a class="blog-card" href="/blog/${p.slug}">
        ${p.cover_image_url ? `<img src="${p.cover_image_url}" alt="${p.title}">` : ""}
        <div class="body">
          <h3>${p.title}</h3>
          <p>${p.excerpt || ""}</p>
          <div class="meta-row">${p.author} · ${new Date(p.published_at).toLocaleDateString("fr-FR")}</div>
        </div>
      </a>
    `).join("");
  } catch { empty.style.display = "block"; empty.textContent = "Erreur de chargement — réessaie dans un instant."; }
})();
