// Détecteur de fatigue publicitaire : le signal classique qu'une créative doit être
// renouvelée est une fréquence élevée (le même public revoit trop souvent l'annonce)
// combinée à un CTR qui baisse. Pas une science exacte — des seuils ajustables, pensés
// comme une alerte à vérifier toi-même, pas un verdict automatique.
const FREQUENCY_ALERT_THRESHOLD = 3;   // au-delà, le même public revoit la pub trop souvent
const CTR_DROP_ALERT_PERCENT = 20;     // baisse relative du CTR entre les deux moitiés de la période

function average(rows, key) {
  if (!rows.length) return 0;
  return rows.reduce((sum, r) => sum + Number(r[key] || 0), 0) / rows.length;
}

// dailySeries : [{date, impressions, clicks, ctr, frequency}, ...] triée par date
// croissante, pour UNE campagne. Compare la première moitié de la fenêtre à la seconde.
function detectFatigue(dailySeries) {
  if (dailySeries.length < 4) {
    return { status: 'donnees_insuffisantes', latestFrequency: null, ctrDropPercent: null };
  }

  const mid = Math.floor(dailySeries.length / 2);
  const ctrFirstHalf = average(dailySeries.slice(0, mid), 'ctr');
  const ctrSecondHalf = average(dailySeries.slice(mid), 'ctr');
  const latestFrequency = Number(dailySeries[dailySeries.length - 1].frequency || 0);
  const ctrDropPercent = ctrFirstHalf > 0 ? ((ctrFirstHalf - ctrSecondHalf) / ctrFirstHalf) * 100 : 0;

  const highFrequency = latestFrequency >= FREQUENCY_ALERT_THRESHOLD;
  const decliningCtr = ctrDropPercent >= CTR_DROP_ALERT_PERCENT;

  const status = highFrequency && decliningCtr ? 'fatigue_probable' : (highFrequency || decliningCtr ? 'a_surveiller' : 'sain');

  return { status, latestFrequency, ctrFirstHalf, ctrSecondHalf, ctrDropPercent, highFrequency, decliningCtr };
}

module.exports = { detectFatigue, FREQUENCY_ALERT_THRESHOLD, CTR_DROP_ALERT_PERCENT };
