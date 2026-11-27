// Détection du risque de désabonnement client — à partir de signaux RÉELLEMENT
// disponibles : trois signaux concrets (facture en retard, aucun projet actif,
// aucun rendez-vous à venir), montrés un par un à l'admin — pas une boîte noire.
//
// Tendance (voir computeTrend ci-dessous) : alimentée par client_risk_history
// (voir migrations/021_churn_history.sql et lib/churnScheduler.js), qui prend un
// instantané du score chaque jour — la limite initialement signalée (score figé,
// pas de dégradation mesurée dans le temps) est corrigée PROGRESSIVEMENT : les
// tout premiers jours après la mise en place, il n'y a simplement pas encore assez
// d'historique pour calculer une vraie tendance (retourne null, affiché comme tel,
// pas inventé).
const FACTOR_WEIGHTS = {
  overdueInvoices: 40,  // au moins une facture en retard de paiement
  noActiveProject: 30,  // aucun projet en cours (tout est terminé, ou rien n'a jamais démarré)
  noUpcomingItem: 20,   // aucun rendez-vous de calendrier à venir
  lowSatisfaction: 10,  // satisfaction chatbot signalée mauvaise (signal faible, texte libre)
};

function computeChurnRisk({ invoices, projects, calendarItems, chatbotStats }, today = new Date()) {
  const factors = [];
  let score = 0;

  const overdue = invoices.filter(i => i.status !== 'paid' && i.due_date && new Date(i.due_date) < today);
  if (overdue.length > 0) {
    score += FACTOR_WEIGHTS.overdueInvoices;
    factors.push({
      key: 'overdueInvoices', weight: FACTOR_WEIGHTS.overdueInvoices,
      label: `${overdue.length} facture(s) en retard de paiement`,
    });
  }

  const activeProjects = projects.filter(p => p.progress < 100);
  if (activeProjects.length === 0) {
    score += FACTOR_WEIGHTS.noActiveProject;
    factors.push({
      key: 'noActiveProject', weight: FACTOR_WEIGHTS.noActiveProject,
      label: projects.length === 0 ? "Aucun projet jamais démarré" : "Tous les projets sont à 100% — rien en cours",
    });
  }

  const upcoming = calendarItems.filter(c => new Date(c.date) >= today);
  if (upcoming.length === 0) {
    score += FACTOR_WEIGHTS.noUpcomingItem;
    factors.push({
      key: 'noUpcomingItem', weight: FACTOR_WEIGHTS.noUpcomingItem,
      label: "Aucun rendez-vous de calendrier à venir",
    });
  }

  const satisfactionText = String((chatbotStats && chatbotStats.satisfaction) || '').toLowerCase();
  const looksLow = /mauvais|faible|bas|poor|low|insatisf|négati/.test(satisfactionText);
  if (looksLow) {
    score += FACTOR_WEIGHTS.lowSatisfaction;
    factors.push({
      key: 'lowSatisfaction', weight: FACTOR_WEIGHTS.lowSatisfaction,
      label: `Satisfaction signalée faible ("${chatbotStats.satisfaction}")`,
    });
  }

  const level = score >= 70 ? 'eleve' : score >= 40 ? 'moyen' : score > 0 ? 'faible' : 'sain';
  return { score, level, factors };
}

// THRESHOLD_CROSS = le déclencheur de la relance automatique (voir
// lib/churnScheduler.js) : le client vient de PASSER au-dessus du seuil, pas
// juste "est actuellement au-dessus" (sinon il recevrait une relance chaque jour
// tant qu'il reste à risque). history = snapshots les plus récents D'ABORD
// (ORDER BY snapshot_date DESC), au moins 2 pour détecter un franchissement.
const OUTREACH_THRESHOLD = 50;

function computeTrend(history) {
  if (!history || history.length < 2) return null;
  const [latest, ...rest] = history;
  const previous = rest[0];
  const deltaPoints = latest.score - previous.score;
  const crossedThreshold = latest.score >= OUTREACH_THRESHOLD && previous.score < OUTREACH_THRESHOLD;
  const oldest = history[history.length - 1];
  return {
    deltaPoints,
    deltaSinceDays: history.length,
    deltaSincePoints: latest.score - oldest.score,
    crossedThreshold,
  };
}

module.exports = { computeChurnRisk, computeTrend, OUTREACH_THRESHOLD, FACTOR_WEIGHTS };
