// Zile Group — barre de navigation commune (site, Espace Client, Créateurs, Partenaires, Admin).
// Une seule ligne dans chaque page : <script src="/assets/zile-nav.js"></script>
// Elle détecte dans quels espaces la personne est déjà connectée et affiche un lien direct vers chacun.

// Jeton anti-CSRF (double-submit cookie) : le serveur pose un cookie "csrf_token"
// lisible par JS (voir server/middleware/security.js) ; ce bloc l'ajoute tout seul
// en en-tête X-CSRF-Token sur chaque requête same-origin qui modifie un état
// (POST/PUT/PATCH/DELETE) — aucun des formulaires du site n'a besoin de s'en
// occuper lui-même, un seul point d'implémentation pour tout le site.
(function () {
  if (window.__csrfPatched) return; window.__csrfPatched = 1;
  function getCookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }
  var SAFE_METHODS = { GET: 1, HEAD: 1, OPTIONS: 1 };
  var originalFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    init = init || {};
    var method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    if (!SAFE_METHODS[method]) {
      var url = null;
      try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) {}
      if (url && url.origin === location.origin) {
        var token = getCookie('csrf_token');
        if (token) {
          var headers = new Headers(init.headers || (input && input.headers) || {});
          headers.set('X-CSRF-Token', token);
          init = Object.assign({}, init, { headers: headers });
        }
      }
    }
    return originalFetch(input, init);
  };
})();

(function () {
  if (window.__zileNav) return; window.__zileNav = 1;

  // Discrétion : doit être IDENTIQUE à ADMIN_SECRET_PATH dans server/.env (et au
  // ADMIN_PATH de admin/assets/admin.js) — pas de build step dans ce projet, donc
  // ces 3 valeurs se mettent à jour à la main ensemble si tu changes le chemin secret.
  var ADMIN_PATH = 'admin';

  // Combinaison clavier secrète (Ctrl+Alt+Maj+Z, n'importe où sur le site public) →
  // accès direct à l'Espace Admin sans aucun lien visible. Ce n'est qu'une couche
  // d'obscurité (le vrai mur reste le mot de passe Argon2id + TOTP) : quiconque lit
  // ce fichier JS public trouvera ADMIN_PATH de toute façon — l'objectif est de ne
  // pas apparaître dans un menu, un sitemap, ou un scan automatique de chemins
  // courants ("/admin" est le premier essai de tout scanner ; une valeur random ne l'est pas).
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && e.altKey && e.shiftKey && e.key.toLowerCase() === 'z') {
      window.location.href = '/' + ADMIN_PATH + '/';
    }
  });

  // TODO-MANUEL : chaque "probe" est la route qui répond 200 quand une session est ouverte.
  // /api/hub/me existe (créé pour le Hub). Les trois autres sont des SUPPOSITIONS : vérifie-les avec
  //   grep -n "router.get" server/routes/auth.js server/routes/partnerAuth.js server/routes/adminAuth.js
  // et corrige le chemin si besoin. Un probe faux n'affiche simplement pas "connecté", rien ne casse.
  var SPACES = [
    { key: 'site',    label: 'Site',           href: '/',            re: /^\/($|index|marketing|automation|contact)/ },
    { key: 'client',  label: 'Espace Client',  href: '/app/',        re: /^\/app/,     probe: '/api/auth/me' },
    { key: 'creator', label: 'Hub Créateurs',  href: '/hub.html',    re: /^\/hub/,     probe: '/api/hub/me' },
    { key: 'partner', label: 'Partenaires',    href: '/partner/',    re: /^\/partner/, probe: '/api/partner-auth/me' },
    { key: 'admin',   label: 'Admin',          href: '/' + ADMIN_PATH + '/', re: new RegExp('^/' + ADMIN_PATH), probe: '/api/' + ADMIN_PATH + '-auth/me', hideUnlessLogged: true }
  ];

  var path = location.pathname, state = {};
  var host = document.createElement('div');
  var root = host.attachShadow({ mode: 'open' }); // styles isolés : aucun conflit avec les pages existantes
  document.body.insertBefore(host, document.body.firstChild);

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function draw() {
    var links = SPACES.filter(function (s) { return !(s.hideUnlessLogged && !state[s.key]); }).map(function (s) {
      var on = s.re.test(path), who = state[s.key];
      return '<a href="' + s.href + '"' + (on ? ' aria-current="page"' : '') + '>' + esc(s.label) +
        (who ? '<i title="Connecté' + (who.name ? ' : ' + esc(who.name) : '') + '"></i>' : '') + '</a>';
    }).join('');
    root.innerHTML = '<style>' +
      ':host{display:block}nav{display:flex;align-items:center;gap:4px;padding:8px 16px;background:#101a2e;color:#fff;font:14px/1.2 "Segoe UI",system-ui,sans-serif;overflow-x:auto;white-space:nowrap}' +
      'b{margin-right:10px;font-family:Georgia,serif;font-size:16px}' +
      'a{color:#dbe2ff;text-decoration:none;padding:7px 12px;border-radius:99px;display:inline-flex;align-items:center;gap:6px}' +
      'a:hover{background:rgba(255,255,255,.12)}a[aria-current]{background:#fff;color:#101a2e;font-weight:600}' +
      'i{width:8px;height:8px;border-radius:50%;background:#4cd694;display:inline-block}' +
      'a:focus-visible{outline:3px solid #f0b83a;outline-offset:2px}' +
      '</style><nav aria-label="Espaces Zile Group"><b>Zile Group</b>' + links + '</nav>';
  }

  draw();
  SPACES.forEach(function (s) {
    if (!s.probe) return;
    fetch(s.probe, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        var u = d.creator || d.user || d.partner || d.admin || d;
        state[s.key] = { name: u && u.name ? u.name : '' };
        draw();
      })
      .catch(function () {});
  });
})();
