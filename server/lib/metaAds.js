// Appels à l'API Marketing de Meta (Graph API) pour récupérer les insights publicitaires
// d'un compte client : impressions, clics, CTR, fréquence — par campagne, par jour.
//
// Honnêteté technique : ceci suppose qu'un token valide a DÉJÀ été obtenu côté Meta
// (App Review + Vérification d'Entreprise pour accéder aux comptes pub de clients
// tiers — voir server/.env.example) et collé dans l'Espace Admin. La lecture (insights,
// structure) demande la permission ads_read ; les actions d'écriture ci-dessous
// (statut, budget) demandent la permission ads_management, encore plus strictement
// revue par Meta puisqu'elles touchent au budget réel du client. Ce module ne fait
// aucune hypothèse sur la provenance du token, il appelle juste l'API.

// Meta déprécie chaque version de la Graph API ~2 ans après sa sortie — vérifie
// developers.facebook.com/docs/graph-api/changelog si cet appel commence à échouer.
const GRAPH_VERSION = 'v27.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

class MetaApiError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'MetaApiError';
    this.code = code; // ex: 190 = token invalide/expiré
  }
}

// Insights quotidiens par campagne sur les `days` derniers jours.
async function fetchDailyCampaignInsights(adAccountId, accessToken, days) {
  const until = new Date();
  const since = new Date(until.getTime() - days * 86400000);
  const fmt = (d) => d.toISOString().slice(0, 10);
  const fields = 'campaign_id,campaign_name,impressions,clicks,ctr,frequency,spend';
  const timeRange = JSON.stringify({ since: fmt(since), until: fmt(until) });

  const url = `${GRAPH_BASE}/${adAccountId}/insights?` + new URLSearchParams({
    level: 'campaign',
    time_increment: '1',
    fields,
    time_range: timeRange,
    limit: '500',
    access_token: accessToken,
  });

  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const err = body.error || {};
    throw new MetaApiError(err.message || `Erreur Meta API (HTTP ${res.status})`, err.code);
  }
  return body.data || [];
}

// Regroupe les lignes quotidiennes plates renvoyées par Meta en une série par campagne,
// triée par date — plus pratique pour détecter une tendance (voir lib/adFatigue.js).
function groupByCampaign(rows) {
  const byCampaign = new Map();
  for (const row of rows) {
    if (!byCampaign.has(row.campaign_id)) {
      byCampaign.set(row.campaign_id, { campaignId: row.campaign_id, campaignName: row.campaign_name, series: [] });
    }
    byCampaign.get(row.campaign_id).series.push({
      date: row.date_start,
      impressions: Number(row.impressions || 0),
      clicks: Number(row.clicks || 0),
      ctr: Number(row.ctr || 0),
      frequency: Number(row.frequency || 0),
      spend: Number(row.spend || 0),
    });
  }
  for (const campaign of byCampaign.values()) campaign.series.sort((a, b) => a.date.localeCompare(b.date));
  return Array.from(byCampaign.values());
}

// Structure du compte pour que l'admin choisisse une cible précise avant de demander
// une action (campagne, ad set avec son budget, annonces).
async function fetchCampaignStructure(adAccountId, accessToken) {
  const fields = 'id,name,status,effective_status,daily_budget,lifetime_budget,'
    + 'adsets{id,name,status,daily_budget,lifetime_budget,ads{id,name,status}}';
  const url = `${GRAPH_BASE}/${adAccountId}/campaigns?` + new URLSearchParams({
    fields, limit: '100', access_token: accessToken,
  });
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const err = body.error || {};
    throw new MetaApiError(err.message || `Erreur Meta API (HTTP ${res.status})`, err.code);
  }
  return body.data || [];
}

// Passe une campagne, un ad set ou une annonce en ACTIVE ou PAUSED. Un seul appel,
// quel que soit le niveau — Meta accepte "status" sur les trois types d'ID.
async function setEntityStatus(entityId, accessToken, status) {
  if (!['ACTIVE', 'PAUSED'].includes(status)) throw new Error(`invalid_status: ${status}`);
  const res = await fetch(`${GRAPH_BASE}/${entityId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ status, access_token: accessToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const err = body.error || {};
    throw new MetaApiError(err.message || `Erreur Meta API (HTTP ${res.status})`, err.code);
  }
  return body;
}

// Budget quotidien d'un ad set, en CENTIMES (ex: 25,00 $ -> 2500) — c'est l'unité que
// l'API Meta attend pour daily_budget, pas des dollars.
async function setAdSetDailyBudget(adSetId, accessToken, dailyBudgetCents) {
  const res = await fetch(`${GRAPH_BASE}/${adSetId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ daily_budget: String(Math.round(dailyBudgetCents)), access_token: accessToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const err = body.error || {};
    throw new MetaApiError(err.message || `Erreur Meta API (HTTP ${res.status})`, err.code);
  }
  return body;
}

module.exports = {
  fetchDailyCampaignInsights, groupByCampaign, fetchCampaignStructure,
  setEntityStatus, setAdSetDailyBudget, MetaApiError, GRAPH_VERSION,
};
