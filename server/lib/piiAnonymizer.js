// Avant tout appel au LLM (Claude), remplace les identifiants structurés — e-mail et
// téléphone — par des jetons stables ([EMAIL_1], [TEL_1]) : la vraie valeur ne quitte
// jamais le serveur Zile Group, mais la conversation garde son sens pour le modèle
// (il peut toujours dire "je vois que vous m'avez donné votre email").
//
// Portée volontairement limitée à l'e-mail et au téléphone — les deux SEULS champs que
// les outils capture_lead/finalize_application demandent explicitement d'extraire, et
// les deux seuls identifiants qu'une expression régulière peut détecter de façon
// fiable. Un prénom seul ("Jean") n'est PAS anonymisé : rien ne permet de distinguer
// fiablement un prénom d'un mot ordinaire par simple regex, sans un vrai modèle de
// reconnaissance d'entités (NER) — et appeler un second LLM juste pour "protéger" la
// donnée l'enverrait quand même à un modèle, ce qui serait contre-productif.

const EMAIL_RE = /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+/g;

// Candidats "ressemble à un numéro" : séquence de chiffres/espaces/points/tirets/
// parenthèses. Filtrés ensuite par looksLikePhone() (7 à 15 chiffres au total) pour
// exclure la plupart des faux positifs (années, prix, "15 minutes").
const PHONE_CANDIDATE_RE = /\+?\(?\d[\d\s.()-]{5,}\d/g;

function looksLikePhone(candidate) {
  const digits = candidate.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function nextIndex(map, prefix) {
  let max = 0;
  const re = new RegExp(`^\\[${prefix}_(\\d+)\\]$`);
  for (const token of Object.values(map)) {
    const m = token.match(re);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

// Remplace e-mails puis téléphones dans `text`, en réutilisant un jeton déjà attribué
// à la même valeur dans `map` (même valeur -> même jeton sur toute la conversation).
// Mute `map` en place (nouvelles correspondances ajoutées si besoin) et retourne le
// texte transformé.
function anonymizeText(text, map) {
  if (typeof text !== 'string' || !text) return text;

  let out = text.replace(EMAIL_RE, (match) => {
    const key = match.toLowerCase();
    if (!map[key]) map[key] = `[EMAIL_${nextIndex(map, 'EMAIL')}]`;
    return map[key];
  });

  out = out.replace(PHONE_CANDIDATE_RE, (match) => {
    if (!looksLikePhone(match)) return match;
    if (!map[match]) map[match] = `[TEL_${nextIndex(map, 'TEL')}]`;
    return map[match];
  });

  return out;
}

// Remplace les jetons ([EMAIL_1], [TEL_1]...) par leur vraie valeur — utilisé sur ce
// que le modèle renvoie (ex: l'e-mail extrait par l'outil capture_lead), puisqu'il n'a
// jamais vu que le jeton. Si le modèle n'a pas recopié de jeton, la valeur reste telle
// quelle (pas de correspondance trouvée) plutôt que de planter.
function deanonymizeValue(value, map) {
  if (typeof value !== 'string' || !value) return value;
  let out = value;
  for (const [real, token] of Object.entries(map)) {
    if (out.includes(token)) out = out.split(token).join(real);
  }
  return out;
}

// Applique deanonymizeValue à tous les champs texte d'un objet (les arguments d'un
// outil) — défense en profondeur si le modèle recopie un jeton dans un champ
// inattendu plutôt que le bon.
function deanonymizeObject(obj, map) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = Array.isArray(obj) ? [] : {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === 'string' ? deanonymizeValue(v, map)
      : (v && typeof v === 'object') ? deanonymizeObject(v, map)
      : v;
  }
  return out;
}

module.exports = { anonymizeText, deanonymizeValue, deanonymizeObject };
