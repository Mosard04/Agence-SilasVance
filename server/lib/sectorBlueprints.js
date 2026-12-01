// Blueprints sectoriels 1-clic : au lieu de créer à la main, projet par projet et
// livrable par livrable, un plan de départ standard pour un nouveau client, l'admin
// choisit son secteur et un clic instancie un plan de départ réaliste (projets +
// livrables + premiers rendez-vous du calendrier de contenu) directement visible
// dans son Espace Client (webapp/) — jusqu'ici, c'était la SEULE façon de remplir
// un portail client : il n'existait aucune route pour créer un projet, même à la
// main (voir routes/portal.js, strictement en lecture).
//
// Secteurs alignés sur ceux déjà détectés par l'agent Neuro-Closer (voir le System
// Prompt dans routes/neuroCloser.js) — pas une liste inventée séparément.
//
// Statuts utilisés = exactement le vocabulaire déjà attendu par l'Espace Client
// (webapp/assets/app.js, fonction statusBadge) : projets/livrables en 'in_progress'
// ou 'todo', rendez-vous de calendrier en 'scheduled'.
//
// 'branch' limité à 'marketing' | 'automation' sur TOUS les projets, même les 4
// secteurs moteurs ci-dessous (ONG, banque, télécom, tourisme-événementiel, voir
// cahier des charges Pilier 1) : ce sont les deux seules valeurs stylées en CSS
// (webapp/assets/app.js, badge ${p.branch}) — une 3e valeur (ex: 'rp-evenementiel')
// s'afficherait sans style, pour aucun bénéfice réel.
const BLUEPRINTS = {
  'e-commerce': {
    label: 'E-commerce',
    projects: [
      {
        name: 'Automatisation des paniers abandonnés', branch: 'automation', status: 'in_progress',
        deliverables: [
          'Audit du tunnel de conversion actuel',
          'Mise en place des relances automatiques (email + WhatsApp)',
          'Tableau de bord de suivi des relances',
        ],
      },
      {
        name: 'Publicité Meta & TikTok', branch: 'marketing', status: 'todo',
        deliverables: [
          'Audit des comptes publicitaires existants',
          'Création de 3 campagnes de test',
          'Rapport de performance à 30 jours',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan e-commerce' },
      { daysFromNow: 10, content: 'Première revue des campagnes publicitaires' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'immobilier': {
    label: 'Immobilier',
    projects: [
      {
        name: 'Réactivité aux leads entrants', branch: 'automation', status: 'in_progress',
        deliverables: [
          'Audit du délai de réponse actuel aux demandes',
          'Chatbot de qualification + notification instantanée',
          'Suivi automatique des leads sans réponse sous 24h',
        ],
      },
      {
        name: 'Mise en valeur des biens (contenu + pub)', branch: 'marketing', status: 'todo',
        deliverables: [
          'Audit des annonces et visuels actuels',
          'Création de 2 campagnes ciblées par quartier',
          'Rapport de performance à 30 jours',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan immobilier' },
      { daysFromNow: 7, content: 'Mise en service du chatbot de qualification' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'sante': {
    label: 'Santé',
    projects: [
      {
        name: 'Réduction des rendez-vous manqués', branch: 'automation', status: 'in_progress',
        deliverables: [
          'Audit du taux actuel de rendez-vous manqués',
          'Rappels automatiques (SMS/WhatsApp) avant chaque rendez-vous',
          'Tableau de bord de suivi du taux de présence',
        ],
      },
      {
        name: 'Visibilité locale', branch: 'marketing', status: 'todo',
        deliverables: [
          'Audit de la présence en ligne actuelle',
          'Optimisation de la fiche établissement',
          'Rapport de visibilité à 30 jours',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan santé' },
      { daysFromNow: 10, content: 'Mise en service des rappels automatiques' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'restauration': {
    label: 'Restauration',
    projects: [
      {
        name: 'Commandes et réservations WhatsApp', branch: 'automation', status: 'in_progress',
        deliverables: [
          'Audit du processus actuel de commande/réservation',
          'Mise en place du chatbot WhatsApp',
          'Tableau de bord des commandes/réservations traitées',
        ],
      },
      {
        name: 'Contenu et visibilité locale', branch: 'marketing', status: 'todo',
        deliverables: [
          'Audit des réseaux sociaux actuels',
          'Plan de contenu (photos plats, promos) sur 30 jours',
          'Rapport de performance à 30 jours',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan restauration' },
      { daysFromNow: 7, content: 'Mise en service du chatbot commandes/réservations' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'pme-b2b': {
    label: 'PME B2B',
    projects: [
      {
        name: 'Prospection et qualification automatisée', branch: 'automation', status: 'in_progress',
        deliverables: [
          'Audit du processus de prospection actuel',
          'Mise en place du chatbot de qualification',
          'Tableau de bord des leads qualifiés',
        ],
      },
      {
        name: 'Présence et crédibilité en ligne', branch: 'marketing', status: 'todo',
        deliverables: [
          'Audit du site et des profils professionnels actuels',
          'Plan de contenu B2B sur 30 jours',
          'Rapport de performance à 30 jours',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan PME B2B' },
      { daysFromNow: 10, content: 'Mise en service du chatbot de qualification' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  // ---- Les 4 secteurs moteurs du cahier des charges (Pilier 1 : "commencer par
  // les secteurs moteurs en Haïti" pour générer de la trésorerie rapidement) ----
  'ong-secteur-public': {
    label: 'ONG & Secteur public',
    projects: [
      {
        name: 'Communication institutionnelle & production audiovisuelle', branch: 'marketing', status: 'in_progress',
        deliverables: [
          'Audit de la communication institutionnelle actuelle',
          'Plan de contenu pour campagnes de sensibilisation (30 jours)',
          'Production d\'un spot/capsule vidéo institutionnel',
          'Trame du rapport annuel',
        ],
      },
      {
        name: 'Suivi automatisé des bénéficiaires/donateurs', branch: 'automation', status: 'todo',
        deliverables: [
          'Audit du processus actuel de suivi des contacts',
          'Notifications automatiques (email/WhatsApp) aux bénéficiaires/partenaires',
          'Tableau de bord de suivi des interactions',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan ONG/secteur public' },
      { daysFromNow: 10, content: 'Première revue de la campagne de sensibilisation' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'banque-finance': {
    label: 'Banque, finance & transferts d\'argent',
    projects: [
      {
        name: 'Acquisition digitale continue', branch: 'marketing', status: 'in_progress',
        deliverables: [
          'Audit des comptes publicitaires et de la présence digitale actuels',
          'Campagnes d\'acquisition Meta/Google en continu',
          'Rapport de performance à 30 jours',
        ],
      },
      {
        name: 'Support client automatisé de premier niveau', branch: 'automation', status: 'todo',
        deliverables: [
          'Audit du volume et de la nature des demandes clients actuelles',
          'Chatbot de premier niveau (soldes, taux, agences, transferts)',
          'Tableau de bord des demandes traitées',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan banque/finance' },
      { daysFromNow: 10, content: 'Première revue des campagnes d\'acquisition' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'telecom-grande-consommation': {
    label: 'Télécommunications & grande consommation',
    projects: [
      {
        name: 'Activation terrain & réseaux sociaux', branch: 'marketing', status: 'in_progress',
        deliverables: [
          'Audit des actions d\'affichage/radio/activation terrain actuelles',
          'Plan de contenu réseaux sociaux sur 30 jours',
          'Rapport de performance de l\'activation',
        ],
      },
      {
        name: 'Service client automatisé à grande échelle', branch: 'automation', status: 'todo',
        deliverables: [
          'Audit du volume de demandes clients actuel',
          'Chatbot WhatsApp de premier niveau (forfaits, points de vente, promotions)',
          'Tableau de bord des demandes traitées',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan télécom/grande consommation' },
      { daysFromNow: 7, content: 'Mise en service du chatbot de service client' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'tourisme-evenementiel': {
    label: 'Tourisme & Événementiel',
    projects: [
      {
        name: 'Mise en valeur de l\'offre & promotion d\'événements', branch: 'marketing', status: 'in_progress',
        deliverables: [
          'Audit des visuels et réseaux sociaux actuels',
          'Plan de contenu (séjours, offres, programmation) sur 30 jours',
          'Campagne de promotion d\'un événement/festival',
        ],
      },
      {
        name: 'Réservations et billetterie automatisées', branch: 'automation', status: 'todo',
        deliverables: [
          'Audit du processus actuel de réservation/billetterie',
          'Chatbot WhatsApp de réservation + confirmation automatique',
          'Tableau de bord des réservations traitées',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan tourisme/événementiel' },
      { daysFromNow: 7, content: 'Mise en service du chatbot de réservation' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
  'educatif': {
    label: 'Éducatif',
    projects: [
      {
        name: 'Inscriptions & admissions', branch: 'automation', status: 'in_progress',
        deliverables: [
          'Audit du parcours actuel de candidature/inscription',
          'Relances automatiques (email + WhatsApp) des dossiers incomplets',
          'Tableau de bord de suivi des inscriptions par statut',
        ],
      },
      {
        name: 'Visibilité & recrutement d\'élèves/étudiants', branch: 'marketing', status: 'todo',
        deliverables: [
          'Audit de la présence en ligne actuelle (site, réseaux, avis)',
          'Plan de contenu (portes ouvertes, témoignages, résultats) sur 30 jours',
          'Campagne ciblée pour la prochaine période d\'admission',
        ],
      },
    ],
    calendarItems: [
      { daysFromNow: 3, content: 'Appel de lancement — présentation du plan éducatif' },
      { daysFromNow: 7, content: 'Mise en service des relances automatiques d\'inscription' },
      { daysFromNow: 30, content: 'Bilan du premier mois' },
    ],
  },
};

function listSectors() {
  return Object.entries(BLUEPRINTS).map(([key, b]) => ({ key, label: b.label }));
}

function getBlueprint(sector) {
  return BLUEPRINTS[sector] || null;
}

module.exports = { listSectors, getBlueprint, BLUEPRINTS };
