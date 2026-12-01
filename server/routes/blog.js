// Blog/SEO public (voir migrations/036_blog.sql) — liste + article au format
// JSON pour site/blog.html, plus une page HTML rendue CÔTÉ SERVEUR pour chaque
// article (voir renderPostPage ci-dessous, montée directement dans server.js)
// avec de vraies balises meta dans le HTML initial — contrairement au reste du
// site qui est du JS côté client, un article de blog doit être indexable même
// par un robot qui n'exécute pas JavaScript.
const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');

const router = express.Router();

router.get('/', ah(async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, slug, title, excerpt, cover_image_url, author, published_at
     FROM blog_posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 50`
  );
  res.json(rows);
}));

router.get('/:slug', ah(async (req, res) => {
  const post = (await db.query(
    "SELECT * FROM blog_posts WHERE slug = $1 AND status = 'published'", [req.params.slug]
  )).rows[0];
  if (!post) return res.status(404).json({ error: 'not_found' });
  res.json(post);
}));

// Échappement minimal pour les balises <meta> (jamais le corps de l'article,
// qui est du HTML de confiance écrit par l'admin — voir migrations/036_blog.sql).
const escAttr = (s) => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Rendu HTML complet d'un article, servi par une route non-API (voir server.js
// `app.get('/blog/:slug', blogRoutes.renderPostPage)`, montée AVANT le
// `express.static` du site pour avoir priorité sur un éventuel fichier statique.
async function renderPostPage(req, res) {
  const post = (await db.query(
    "SELECT * FROM blog_posts WHERE slug = $1 AND status = 'published'", [req.params.slug]
  )).rows[0];
  if (!post) return res.status(404).sendFile(require('path').join(__dirname, '..', '..', 'site', '404.html'));

  // Le meta titre (s'il est fourni) inclut déjà généralement le nom de marque —
  // ne jamais lui rajouter " — Zile Group" par-dessus, seulement au titre brut.
  const pageTitle = post.meta_title ? escAttr(post.meta_title) : `${escAttr(post.title)} — Zile Group`;
  const title = escAttr(post.meta_title || post.title);
  const description = escAttr(post.meta_description || post.excerpt);
  const cover = post.cover_image_url ? escAttr(post.cover_image_url) : '';

  res.type('html').send(`<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${pageTitle}</title>
<meta name="description" content="${description}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
${cover ? `<meta property="og:image" content="${cover}">` : ''}
<meta property="og:type" content="article">
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css">
<style>.article-body{ max-width:680px; margin:0 auto; line-height:1.7; } .article-body h2{ font-family:var(--display); margin-top:34px; margin-bottom:12px; } .article-body p{ margin-bottom:16px; } .article-body img{ max-width:100%; border-radius:var(--radius); }</style>
</head>
<body>
<nav class="nav">
  <div class="nav-inner">
    <a href="/index.html" class="logo"><span class="dot-mkt">●</span><span class="dot-auto">●</span> Zile<span style="color:var(--text-muted)">Group</span></a>
    <div class="nav-links">
      <a href="/marketing.html">Marketing</a>
      <a href="/automation.html">Automatisation</a>
      <a href="/dev.html">Développement</a>
      <a href="/blog.html" style="color:var(--gold)">Blog</a>
      <a href="/contact.html">Nous contacter</a>
    </div>
  </div>
</nav>
<header style="padding:60px 0 20px;">
  <div class="wrap" style="max-width:680px; margin:0 auto; text-align:center;">
    <p class="eyebrow">${escAttr(post.author)} · ${new Date(post.published_at).toLocaleDateString('fr-FR')}</p>
    <h1 style="font-size:clamp(26px,4vw,38px); margin-top:12px;">${escAttr(post.title)}</h1>
  </div>
</header>
${cover ? `<div class="wrap" style="max-width:680px; margin:0 auto 30px;"><img src="${cover}" alt="${title}" style="width:100%; border-radius:var(--radius);"></div>` : ''}
<section class="section" style="padding-top:0;">
  <div class="wrap article-body">${post.body_html}</div>
</section>
<footer>
  <div class="wrap">
    <span>Marketing de performance &amp; automatisation IA, depuis Haïti.</span>
    <span style="display:flex; gap:16px; flex-wrap:wrap;">
      <a href="/blog.html">Tous les articles</a>
      <a href="/contact.html">Nous contacter</a>
      <a href="/app/index.html" style="color:var(--gold);">Espace Client →</a>
    </span>
    <span>© 2026 Zile Group</span>
  </div>
</footer>
</body>
</html>`);
}

module.exports = router;
module.exports.renderPostPage = renderPostPage;
