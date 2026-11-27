// Détecteur de goulots d'étranglement : pour un entonnoir (suite d'étapes ordonnées,
// chacune avec un nombre d'entrées sur une période), calcule le taux de conversion
// entre chaque étape consécutive et repère la transition la plus faible — c'est elle
// le "goulot" qui mérite l'attention, pas une moyenne globale qui noie le problème.

function computeFunnel(stages) {
  const transitions = [];
  for (let i = 0; i < stages.length - 1; i++) {
    const from = stages[i];
    const to = stages[i + 1];
    const rate = from.count > 0 ? to.count / from.count : null;
    transitions.push({ from: from.name, to: to.name, fromCount: from.count, toCount: to.count, rate });
  }
  const ranked = transitions.filter(t => t.rate !== null);
  const bottleneck = ranked.length ? ranked.reduce((worst, t) => (t.rate < worst.rate ? t : worst)) : null;
  return { stages, transitions, bottleneck };
}

// Compare la même transition entre la période actuelle et la précédente (même durée,
// juste avant) : un goulot qui s'aggrave (perte de 15 points ou plus) est plus urgent
// qu'un goulot stable, même si son taux instantané n'est pas le plus bas des deux.
const DEGRADING_THRESHOLD_POINTS = 15;

function compareTrend(current, previous) {
  return current.transitions.map((t, i) => {
    const prev = previous.transitions[i];
    const deltaPoints = t.rate != null && prev && prev.rate != null ? (t.rate - prev.rate) * 100 : null;
    return {
      ...t,
      previousRate: prev ? prev.rate : null,
      deltaPoints,
      degrading: deltaPoints !== null && deltaPoints <= -DEGRADING_THRESHOLD_POINTS,
    };
  });
}

module.exports = { computeFunnel, compareTrend };
