// Affiche les paliers dans la section "Créateurs" du site vitrine.
// Source unique des prix : server/config/hubConfig.js (route publique /api/hub/plans).
(function () {
  var box = document.getElementById('zch-plans');
  if (!box) return;
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  fetch('/api/hub/plans').then(function (r) { return r.json(); }).then(function (d) {
    box.innerHTML = d.plans.map(function (p) {
      var price = p.price === 0 ? 'Gratuit' : p.price.toFixed(2).replace('.00', '') + ' $<small> / mois</small>';
      return '<div class="zch-plan"><span>' + esc(p.label) + '</span><b>' + price + '</b><small>' + esc(p.features[0]) + '</small></div>';
    }).join('');
  }).catch(function () { box.style.display = 'none'; }); // si l'API est indisponible, on cache simplement les prix
})();
