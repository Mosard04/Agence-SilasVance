(function () {
const $ = s => document.querySelector(s);
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const V = h => { $('#view').innerHTML = h; };
let me = null, cur = 'gen', lastScript = '';

async function api(path, body) {
  const r = await fetch('/api/hub' + path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Erreur');
  return d;
}
const TABS = [['gen', 'Script viral'], ['tp', 'Téléprompteur'], ['assets', 'Assets'], ['score', 'Neuro-Score'], ['trend', 'Tendances'], ['escrow', 'Missions'], ['plan', 'Abonnement']];
function nav() { $('#nav').innerHTML = me ? TABS.map(t => `<button role="tab" aria-selected="${t[0] === cur}" data-t="${t[0]}">${t[1]}</button>`).join('') : ''; $('#out').hidden = !me; }
$('#nav').addEventListener('click', e => { const t = e.target.dataset.t; if (t) { cur = t; nav(); R[t](); } });
$('#out').addEventListener('click', async () => { await api('/logout', {}); me = null; nav(); rAuth(); });
const field = (id, label, extra = '') => `<div><label for="${id}">${label}</label><input id="${id}" ${extra}></div>`;
const fail = (el, e) => { $(el).innerHTML = `<p class="err">${esc(e.message)}</p>`; };

/* Auth — inscription libre fermée : accès uniquement pour les créateurs déjà validés
   via l'entretien de sélection du Gatekeeper IA (voir /createurs.html). */
function rAuth() {
  V(`<div class="card" style="max-width:480px"><h2>Connexion</h2>
  <p class="mut">Content de te revoir.</p>
  ${field('a_email', 'E-mail', 'type="email" autocomplete="email"')}${field('a_pw', 'Mot de passe', 'type="password" autocomplete="current-password"')}
  <button class="p" id="a_go">Me connecter</button><div id="a_err"></div>
  <p class="mut">Cet espace est réservé aux comptes déjà provisionnés par Zile Group.</p></div>`);
  $('#a_go').onclick = async () => {
    try {
      const b = { email: $('#a_email').value, password: $('#a_pw').value };
      me = (await api('/login', b)).creator; cur = 'gen'; nav(); R.gen();
    } catch (e) { fail('#a_err', e); }
  };
}

/* Script */
function rGen() {
  V(`<div class="card"><h2>Générateur Hook / Rétention / CTA</h2><p class="mut">Accroche dans les 3 premières secondes, boucles ouvertes, un seul appel à l’action.</p>
  <div class="grid">${field('g_niche', 'Ta niche', 'value="' + esc(me.niche) + '"')}${field('g_topic', 'Sujet de la vidéo')}
  <div><label for="g_hook">Accroche</label><select id="g_hook"><option value="curio">Curiosité</option><option value="contra">Contre-pied</option><option value="chiffre">Chiffre / liste</option><option value="douleur">Douleur</option></select></div>
  <div><label for="g_dur">Durée (s)</label><select id="g_dur"><option>15</option><option selected>30</option><option>45</option><option>60</option></select></div>
  <div><label for="g_cta">Appel à l’action</label><select id="g_cta"><option value="follow">Abonnement</option><option value="comment">Commentaire</option><option value="save">Enregistrement</option><option value="dm">Message privé</option></select></div></div>
  <button class="p" id="g_go">Générer mon script</button><div class="note">Modèles de structure, pas une IA générative : tu ajoutes ta voix.</div><div id="g_out"></div></div>`);
  $('#g_go').onclick = async () => {
    try {
      const s = (await api('/scripts', { niche: $('#g_niche').value, topic: $('#g_topic').value, hook: $('#g_hook').value, dur: +$('#g_dur').value, cta: $('#g_cta').value })).script;
      lastScript = s.text;
      $('#g_out').innerHTML = `<div class="blk"><b>Accroche (0-3 s)</b><br>${esc(s.hook)}</div>${s.body.map((b, i) => `<div class="blk"><b>Rétention ${i + 1}</b><br>${esc(b)}</div>`).join('')}<div class="blk"><b>CTA</b><br>${esc(s.cta)}</div><p class="mut">≈ ${s.words} mots.</p><button class="s" id="g_cp">Copier</button><button class="s" id="g_tp">Ouvrir dans le téléprompteur</button>`;
      $('#g_cp').onclick = () => navigator.clipboard && navigator.clipboard.writeText(s.text).catch(() => {});
      $('#g_tp').onclick = () => { cur = 'tp'; nav(); R.tp(); };
    } catch (e) { fail('#g_out', e); }
  };
}

/* Téléprompteur (100 % navigateur) */
let raf, pos = 0, play = true, last = 0;
function rTp() {
  V(`<div class="card"><h2>Téléprompteur</h2><p class="mut">Colle ton texte ou reprends ton script. Vitesse, taille et miroir réglables.</p><textarea id="t_in" placeholder="Ton texte ici">${esc(lastScript)}</textarea><button class="p" id="t_go">Lancer</button></div>`);
  $('#t_go').onclick = () => { lastScript = $('#t_in').value; $('#tpt').textContent = lastScript || 'Écris d’abord ton texte.'; $('#tp').style.display = 'block'; pos = 0; play = true; $('#tpPlay').textContent = 'Pause'; $('#tpt').style.fontSize = $('#tpSz').value + 'px'; last = performance.now(); loop(last); };
}
function loop(t) { const el = $('#tpt'), dt = (t - last) / 1000; last = t; if (play) pos += dt * +$('#tpSp').value; el.style.top = innerHeight * .35 + 'px'; el.style.transform = `translateY(${-pos}px)` + (el.dataset.m ? ' scaleX(-1)' : ''); if (pos < el.offsetHeight + innerHeight) raf = requestAnimationFrame(loop); }
$('#tpSz').oninput = () => { $('#tpt').style.fontSize = $('#tpSz').value + 'px'; };
$('#tpPlay').onclick = () => { play = !play; $('#tpPlay').textContent = play ? 'Pause' : 'Reprendre'; last = performance.now(); };
$('#tpRst').onclick = () => { pos = 0; };
$('#tpMir').onclick = () => { const e = $('#tpt'); e.dataset.m = e.dataset.m ? '' : '1'; };
$('#tpX').onclick = () => { $('#tp').style.display = 'none'; cancelAnimationFrame(raf); };

/* Assets */
async function rAssets() {
  V('<p class="mut">Chargement…</p>');
  try {
    const { assets } = await api('/assets');
    V(`<div class="card"><h2>Bibliothèque d’assets</h2><p class="mut">Réglages prêts à copier dans CapCut, Premiere ou DaVinci.</p></div><div class="grid">${assets.map(a => `<div class="card"><span class="tag">${esc(a.category)}</span><span class="tag">${esc(a.tag)}</span><h3>${esc(a.name)}</h3>${a.locked ? '<p class="mut">Inclus dans le palier Créateur.</p>' : `<p class="mut">${esc(a.settings)}</p>${a.fileUrl ? `<a class="s" href="${esc(a.fileUrl)}" download>Télécharger</a>` : ''}<button class="s" data-c="${esc(a.name + ' : ' + a.settings)}">Copier les réglages</button>`}</div>`).join('')}</div>`);
    $('#view').onclick = e => { const c = e.target.dataset.c; if (c && navigator.clipboard) navigator.clipboard.writeText(c).catch(() => {}); };
  } catch (e) { fail('#view', e); }
}

/* Neuro-Score */
const SF = [['fol', 'Abonnés', 5000], ['views', 'Vues moyennes / vidéo', 1500], ['likes', 'Likes moyens', 90], ['comm', 'Commentaires moyens', 12], ['shares', 'Partages moyens', 8], ['ret', 'Rétention moyenne (%)', 42], ['freq', 'Publications / semaine', 3]];
function showScore(r) {
  $('#s_out').innerHTML = `<div class="card" style="margin-top:14px"><div class="big">${r.total}<span class="mut" style="font-size:20px">/100</span></div><h3>${esc(r.level)}</h3>${r.parts.map(p => `<p class="mut" style="margin:10px 0 4px">${esc(p.label)} (poids ${p.weight} %)</p><div class="bar"><i style="width:${Math.round(p.ratio * 100)}%"></i></div>`).join('')}<p class="mut">Levier prioritaire : <b>${esc(r.weakest)}</b>.</p><p class="mut">Score déclaratif, non vérifié.</p></div>`;
}
async function rScore() {
  let prev = {}; try { prev = await api('/score'); } catch (e) {}
  const v = prev.inputs || {};
  V(`<div class="card"><h2>Neuro-Score</h2><p class="mut">Un indice d’autorité à formule ouverte, calculé à partir de tes chiffres.</p><div class="grid">${SF.map(f => field('s_' + f[0], f[1], 'type="number" min="0" value="' + (v[f[0]] != null ? v[f[0]] : f[2]) + '"')).join('')}</div><button class="p" id="s_go">Calculer et enregistrer</button><div id="s_out"></div><div class="note">Les chiffres sont déclaratifs : la vérification par captures ou API des plateformes viendra ensuite.</div></div>`);
  if (prev.total != null) showScore(prev);
  $('#s_go').onclick = async () => { try { showScore(await api('/score', Object.fromEntries(SF.map(f => [f[0], +$('#s_' + f[0]).value || 0])))); } catch (e) { fail('#s_out', e); } };
}

/* Tendances */
async function rTrend() {
  try {
    const { report } = await api('/trends');
    if (!report) return V('<div class="card"><h2>Tendances</h2><p class="mut">Le premier rapport sera publié bientôt.</p></div>');
    const dir = { up: 'hausse', flat: 'stable', down: 'baisse' };
    V(`<div class="card"><h2>Rapport tendances ${esc(report.quarter)}</h2>${report.isIllustrative ? '<div class="note">Exemple illustratif : ces valeurs ne sont pas encore des mesures réelles.</div>' : ''}${report.items.map(t => `<p style="margin:12px 0 4px"><b>${esc(t.label)}</b> <span class="tag">${dir[t.direction]}</span></p><div class="bar"><i style="width:${t.strength}%"></i></div>`).join('')}</div>`);
  } catch (e) { fail('#view', e); }
}

/* Missions à fonds bloqués */
const ST = ['published', 'funded', 'delivered', 'validated', 'released'], STL = ['Publiée', 'Financée', 'Livrée', 'Validée', 'Fonds libérés'];
const HINT = { published: 'En attente du dépôt des fonds par la marque.', funded: 'Fonds bloqués : tu peux livrer.', delivered: 'Livraison envoyée : en attente de validation.', validated: 'Validée : libération des fonds en cours.', released: 'Terminé : tu es payé.', disputed: 'Litige ouvert : notre équipe te contacte.', cancelled: 'Mission annulée.' };
async function rEscrow() {
  try {
    const { missions } = await api('/escrow');
    V(`<div class="card"><h2>Missions à fonds bloqués</h2><p class="mut">Le budget est bloqué avant que tu commences et libéré à la validation de ta livraison.</p></div>${missions.length ? missions.map(m => { const k = ST.indexOf(m.status); return `<div class="card"><h3>${esc(m.title)} <span class="tag">${m.amount} ${esc(m.currency)}</span></h3><div class="step">${STL.map((s, i) => `<span class="${i <= k ? 'on' : ''}">${s}</span>`).join('')}</div><p class="mut">${HINT[m.status]}</p>${m.status === 'funded' ? `<input id="d_${m.id}" placeholder="Lien de ta livraison (https://…)"><button class="s" data-d="${m.id}">Envoyer ma livraison</button>` : ''}</div>`; }).join('') : '<div class="card"><p class="mut">Aucune mission pour le moment. Améliore ton Neuro-Score : c’est lui qui te rend visible.</p></div>'}<div id="e_err"></div>`);
    $('#view').onclick = async e => { const id = e.target.dataset.d; if (!id) return; try { await api('/escrow/' + id + '/deliver', { url: $('#d_' + id).value }); R.escrow(); } catch (x) { fail('#e_err', x); } };
  } catch (e) { fail('#view', e); }
}

const PROVIDER_LABEL = { stripe: 'Carte bancaire', paypal: 'PayPal', moncash: 'MonCash', natcash: 'Natcash' };

/* Bannière de retour après un aller-retour PayPal/MonCash/Natcash (?plan=...) —
   purement visuelle, le vrai statut vient de /plans (me.plan), jamais de l'URL. */
function planBanner() {
  const v = new URLSearchParams(location.search).get('plan');
  const msg = { success: 'Paiement reçu — ton palier est activé !', cancelled: 'Paiement annulé.', failed: 'Le paiement n’a pas pu être confirmé — réessaie.', unknown: 'Impossible de confirmer ce paiement.' }[v];
  return msg ? `<div class="card" style="border-color:var(${v === 'success' ? '--ok' : '--red'})"><p>${esc(msg)}</p></div>` : '';
}

/* Abonnement : prix viennent du serveur (config/hubConfig.js), passerelles actives aussi */
async function rPlan() {
  try {
    const { plans, paymentProviders } = await api('/plans');
    const providers = paymentProviders || {};
    V(`${planBanner()}<div class="card"><h2>Abonnement</h2><p class="mut">Ton palier actuel : <b>${esc(me.plan)}</b>. Le palier est activé dès confirmation du paiement.</p><div id="p_msg"></div></div><div class="grid">${plans.map(p => `<div class="card"><h3>${esc(p.label)}</h3><div class="big" style="font-size:30px">${p.price === 0 ? '0 $' : p.price.toFixed(2).replace('.00', '') + ' $'}<span class="mut" style="font-size:14px">${p.price ? ' / mois' : ''}</span></div><ul class="mut" style="padding-left:18px">${p.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>${p.key === 'free' ? '' : me.plan === p.key ? '<span class="tag">Actif</span>' : `
      <div>${Object.keys(PROVIDER_LABEL).filter(k => providers[k]).map(k => `<button class="s" data-pay="${esc(k)}" data-plan="${esc(p.key)}">Payer — ${PROVIDER_LABEL[k]}</button>`).join('')}</div>
      <button class="s" style="background:var(--chip);" data-request="${esc(p.key)}">Demander ce palier (autre moyen de paiement)</button>
    `}</div>`).join('')}</div>`);
    $('#view').onclick = async e => {
      const payProvider = e.target.dataset.pay, requestPlan = e.target.dataset.request;
      if (payProvider) {
        const plan = e.target.dataset.plan;
        e.target.disabled = true;
        try {
          const r = await api(`/plan/pay/${payProvider}`, { plan });
          if (r.url) { location.href = r.url; return; }
        } catch (x) { fail('#p_msg', x); }
        e.target.disabled = false;
        return;
      }
      if (requestPlan) {
        try {
          const r = await api('/plan/request', { plan: requestPlan });
          $('#p_msg').innerHTML = `<p>${esc(r.message)}</p>`;
        } catch (x) { fail('#p_msg', x); }
      }
    };
  } catch (e) { fail('#view', e); }
}

const R = { gen: rGen, tp: rTp, assets: rAssets, score: rScore, trend: rTrend, escrow: rEscrow, plan: rPlan };
api('/me').then(d => { me = d.creator; nav(); R.gen(); }).catch(() => { nav(); rAuth(); });
})();
