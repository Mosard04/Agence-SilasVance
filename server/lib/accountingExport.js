// Export comptable 1-clic : transforme les données financières brutes (factures
// ventilées, commissions partenaires, coûts d'API Claude) en un journal comptable
// normalisé — une ligne par mouvement avec une catégorie claire (revenu réel / simple
// transit / charge), pas trois tableaux différents que l'admin ou le comptable
// devrait recouper à la main.
//
// Honnêteté comptable : le "budget publicitaire" d'une facture n'est PAS un revenu
// de l'agence (il transite vers Meta/Google pour le compte du client) — seuls les
// "honoraires agence" en sont un. Les séparer ici évite de déclarer un chiffre
// d'affaires gonflé par de l'argent qui ne reste jamais dans les comptes de l'agence.
const CATEGORY_LABEL = {
  revenu_honoraires: 'Honoraires agence (revenu)',
  transit_budget_pub: 'Budget publicitaire (transit, pas un revenu)',
  facture_non_ventilee: 'Facture non ventilée',
  charge_commission: 'Commission partenaire (charge)',
  charge_ia: "Coût API Claude (charge d'exploitation)",
};

function buildLedgerEntries({ invoices, commissions, aiCosts }) {
  const entries = [];

  for (const inv of invoices) {
    const date = String(inv.due_date || '').slice(0, 10);
    const hasBreakdown = inv.ad_budget_usd !== null && inv.agency_fee_usd !== null;
    if (hasBreakdown) {
      if (Number(inv.agency_fee_usd) > 0) {
        entries.push({
          date, category: 'revenu_honoraires', categoryLabel: CATEGORY_LABEL.revenu_honoraires,
          reference: inv.code, description: `Honoraires — ${inv.client_name || ''}`.trim(),
          amount: Number(inv.agency_fee_usd), currency: inv.currency, status: inv.status,
        });
      }
      if (Number(inv.ad_budget_usd) > 0) {
        entries.push({
          date, category: 'transit_budget_pub', categoryLabel: CATEGORY_LABEL.transit_budget_pub,
          reference: inv.code, description: `Budget publicitaire — ${inv.client_name || ''}`.trim(),
          amount: Number(inv.ad_budget_usd), currency: inv.currency, status: inv.status,
        });
      }
    } else {
      entries.push({
        date, category: 'facture_non_ventilee', categoryLabel: CATEGORY_LABEL.facture_non_ventilee,
        reference: inv.code, description: `Facture — ${inv.client_name || ''}`.trim(),
        amount: Number(inv.amount), currency: inv.currency, status: inv.status,
      });
    }
  }

  for (const c of commissions) {
    entries.push({
      date: String(c.date || '').slice(0, 10),
      category: 'charge_commission', categoryLabel: CATEGORY_LABEL.charge_commission,
      reference: `${c.partnerName} / ${c.invoiceCode}`,
      description: c.description || 'Commission',
      amount: Number(c.commissionAmount), currency: c.currency, status: c.payoutStatus,
    });
  }

  for (const a of aiCosts) {
    entries.push({
      date: String(a.month || '').slice(0, 10),
      category: 'charge_ia', categoryLabel: CATEGORY_LABEL.charge_ia,
      reference: `${a.agent} / ${a.model}`,
      description: `${a.calls} appel(s) API`,
      amount: Number(a.costUsd), currency: 'USD', status: null,
    });
  }

  entries.sort((a, b) => a.date.localeCompare(b.date));
  return entries;
}

function escapeCsvField(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// BOM UTF-8 en tête : sans lui, Excel (très utilisé par les comptables) interprète
// mal les caractères accentués dans un CSV UTF-8.
function toCsv(entries) {
  const headers = ['date', 'categorie', 'reference', 'description', 'montant', 'devise', 'statut'];
  const lines = [headers.join(',')];
  for (const e of entries) {
    lines.push([e.date, e.categoryLabel, e.reference, e.description, e.amount.toFixed(2), e.currency, e.status || '']
      .map(escapeCsvField).join(','));
  }
  return '﻿' + lines.join('\r\n');
}

module.exports = { buildLedgerEntries, toCsv, CATEGORY_LABEL };
