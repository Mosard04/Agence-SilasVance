const express = require('express');
const db = require('../db');
const ah = require('../lib/asyncRoute');
const { requireAuth } = require('../middleware/auth');
const secretsStore = require('../lib/secretsStore');
const metaAds = require('../lib/metaAds');
const wallet = require('../lib/wallet');

const router = express.Router();

// Every lookup below is scoped to req.user.clientId, so a logged-in client
// can only ever read their own rows — this is the row-level isolation
// described in the blueprint (Client A can never see Client B's data).
router.get('/data', requireAuth, ah(async (req, res) => {
  const clientId = req.user.clientId;

  const client = (await db.query('SELECT * FROM clients WHERE id = $1', [clientId])).rows[0];
  if (!client) return res.status(404).json({ error: 'client_not_found' });

  // Marque blanche (voir migrations/041_agency_branding.sql) - NULL partout si
  // l'agence (ou l'agence bootstrap "Zile Group" elle-meme) n'a rien personnalise,
  // l'Espace Client garde alors son look par defaut sans rien a verifier cote front.
  const agency = (await db.query(
    'SELECT display_name, logo_url, primary_color, support_email FROM agencies WHERE id = $1', [client.agency_id]
  )).rows[0];
  const branding = agency ? {
    displayName: agency.display_name, logoUrl: agency.logo_url, primaryColor: agency.primary_color, supportEmail: agency.support_email,
  } : null;

  const projectRows = (await db.query('SELECT * FROM projects WHERE client_id = $1', [clientId])).rows;
  const projects = await Promise.all(projectRows.map(async p => ({
    ...p,
    deliverables: (await db.query('SELECT * FROM deliverables WHERE project_id = $1', [p.id])).rows,
  })));

  const calendar = (await db.query('SELECT * FROM calendar_items WHERE client_id = $1 ORDER BY date', [clientId])).rows;

  const rawStats = (await db.query('SELECT * FROM chatbot_stats WHERE client_id = $1', [clientId])).rows[0];
  const chatbotStats = rawStats
    ? { handled: rawStats.handled, avgReply: rawStats.avg_reply, satisfaction: rawStats.satisfaction }
    : { handled: 0, avgReply: '—', satisfaction: '—' };

  const invoices = (await db.query('SELECT * FROM invoices WHERE client_id = $1 ORDER BY due_date', [clientId])).rows;

  // Grand livre transparent : cumul de ce qui a été facturé comme budget pub vs
  // honoraires agence (voir migrations/018_invoice_ledger.sql) — seules les factures
  // DÉJÀ ventilées par l'admin comptent (ad_budget_usd non NULL).
  const ledgered = invoices.filter(i => i.ad_budget_usd !== null);
  const totalAdBudget = ledgered.reduce((s, i) => s + Number(i.ad_budget_usd), 0);
  const totalAgencyFee = ledgered.reduce((s, i) => s + Number(i.agency_fee_usd), 0);

  // Rapprochement avec la DÉPENSE RÉELLE sur Meta Ads, si ce client a un compte
  // publicitaire connecté (voir lib/metaAds.js) — la vraie preuve de transparence :
  // pas seulement "voici ce qu'on t'a facturé", mais "voici ce qui a vraiment été
  // dépensé sur ton compte". Dégradation gracieuse : aucune connexion, ou erreur
  // Meta (token expiré...), et ce rapprochement est simplement absent — le reste du
  // portail continue de fonctionner normalement.
  let realAdSpend90d = null;
  const adAccounts = (await db.query(
    "SELECT id, ad_account_id FROM client_ad_accounts WHERE client_id = $1 AND platform = 'meta' AND status = 'active'",
    [clientId]
  )).rows;
  if (adAccounts.length > 0) {
    try {
      let total = 0;
      for (const acc of adAccounts) {
        const token = await secretsStore.get(`meta_ads_token:${acc.id}`);
        if (!token) continue;
        const insightRows = await metaAds.fetchDailyCampaignInsights(acc.ad_account_id, token, 90);
        total += insightRows.reduce((s, r) => s + Number(r.spend || 0), 0);
      }
      realAdSpend90d = total;
    } catch (e) {
      realAdSpend90d = null;
    }
  }

  const ledger = { totalAdBudget, totalAgencyFee, realAdSpend90d };

  // Le client a besoin de savoir QUELLES passerelles sont branchées pour
  // n'afficher que les boutons "Payer" réellement utilisables — jamais les
  // clés elles-mêmes, seulement des booléens (même principe que l'onglet
  // admin "Passerelles de paiement", voir routes/admin.js GET /payment-settings).
  const [stripeKey, paypalId, paypalSecret, moncashId, moncashSecret,
    natcashPrivateKey, natcashPartnerCode, natcashFunctionCode, natcashUsername, natcashPassword, natcashCallbackUrl] = await Promise.all([
    secretsStore.get('stripe_secret_key'), secretsStore.get('paypal_client_id'), secretsStore.get('paypal_client_secret'),
    secretsStore.get('moncash_client_id'), secretsStore.get('moncash_client_secret'),
    secretsStore.get('natcash_private_key'), secretsStore.get('natcash_partner_code'), secretsStore.get('natcash_function_code'),
    secretsStore.get('natcash_username'), secretsStore.get('natcash_password'), secretsStore.get('natcash_callback_url'),
  ]);
  const paymentProviders = {
    stripe: !!stripeKey,
    paypal: !!(paypalId && paypalSecret),
    moncash: !!(moncashId && moncashSecret),
    natcash: !!(natcashPrivateKey && natcashPartnerCode && natcashFunctionCode && natcashUsername && natcashPassword && natcashCallbackUrl),
  };

  // Portefeuille interne (voir lib/wallet.js) — soldé en USD, +15% de bonus à
  // chaque recharge via une passerelle réelle.
  const walletRow = await wallet.getWallet(clientId);
  const walletInfo = { balanceUsd: Number(walletRow.balance_usd), bonusRate: wallet.BONUS_RATE };

  // Missions à fonds bloqués où CE client est la marque qui sponsorise (voir
  // routes/escrow.js) — absent pour la quasi-totalité des clients (champ
  // optionnel côté admin), donc toujours un tableau, jamais une erreur.
  const escrowMissions = (await db.query(
    'SELECT * FROM escrow_missions WHERE brand_client_id = $1 ORDER BY created_at DESC', [clientId]
  )).rows;

  res.json({ client, projects, calendar, chatbotStats, invoices, ledger, paymentProviders, wallet: walletInfo, escrowMissions, branding });
}));

module.exports = router;
