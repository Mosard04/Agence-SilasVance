# Zile Group — Site + Espace Client (avec vrai backend)

```
project/
├── site/       → Site vitrine public (accueil, /marketing, /automation) — FR/EN/ES
├── webapp/     → Espace Client (portail) — FR/EN/ES, maintenant branché sur une vraie API
└── server/     → Backend Node.js/Express + base de données JSON persistante (lowdb, 100% JavaScript, aucune compilation) + génération de PDF
```

> **Note :** la base de données utilise désormais **lowdb** (fichier JSON, 100% JavaScript) au lieu de SQLite. `better-sqlite3` nécessitait de compiler du code natif à l'installation, ce qui posait problème avec les versions très récentes de Node (ex : v24). Avec lowdb, `npm install` ne compile plus rien — ça fonctionne avec n'importe quelle version de Node.

## Nouveauté — Dépôt vidéo (monteurs/partenaires → validation → publication)

- **Où les partenaires envoient leurs vidéos :** onglet "Vidéos" dans `/partner/dashboard.html` — formulaire d'upload (300MB max, formats vidéo courants), avec client, description et plateforme visée.
- **Où tu supervises :** onglet "Vidéothèque" dans `/admin/dashboard.html` — tu vois toutes les vidéos soumises, tu peux les visionner, et faire avancer leur statut : *Soumis → En révision → Approuvé → Publié* (ou Rejeté).
- **Important, honnêtement :** ce système gère la **soumission et la validation en interne** — il ne publie **pas automatiquement** sur Instagram/TikTok/Facebook. Une vraie publication automatique nécessite de connecter les vraies API de chaque réseau (Meta Graph API, TikTok API), ce qui demande un compte développeur approuvé par chaque plateforme — une démarche à faire toi-même, comme pour Airtable ou Wise. Pour l'instant, "Publié" veut dire "approuvé et prêt, à publier manuellement ou via l'outil de programmation que tu utilises déjà."
- Les fichiers vidéo sont stockés localement dans `server/uploads/videos/` — pense à les sauvegarder régulièrement, comme pour `empire.json`.

## Nouveauté — Espace Admin (le tien, pour tout piloter sans toucher au code)

- **URL :** `http://localhost:3000/admin/`
- **Identifiants de départ :** `admin@zilegroup.com` / `ChangeMoiVite123` — **change ce mot de passe dès ta première connexion** (onglet "Sécurité" dans le tableau de bord, en bas de la barre latérale).
- **Ce que tu peux y faire, sans jamais ouvrir de fichier ni taper une commande :**
  - Voir tous les **leads** reçus via le formulaire de contact
  - Voir toutes les **demandes d'Audit Boomerang**, avec leurs réponses complètes
  - **Créer un nouveau client** (remplace `create-client.js`) — formulaire simple, le client peut se connecter immédiatement sur `/app/`
  - **Créer un nouveau partenaire** (remplace `create-partner.js`) — pareil, connexion immédiate sur `/partner/`
  - **Lier une commission à une facture** (remplace `create-commission.js`)
  - **Marquer une commission comme versée** une fois le vrai virement effectué
  - **Mettre à jour le compteur en haut du site** (heures éliminées, CA généré, erreurs évitées) — remplace le besoin d'Airtable ou d'un appel API manuel

Les 3 scripts (`create-client.js`, `create-partner.js`, `create-commission.js`) restent dans le dossier si tu préfères automatiser ça plus tard (ex: script de migration en masse), mais **ne sont plus nécessaires au quotidien**.

## Nouveauté — Espace Partenaire (suivi des commissions)

Un **troisième espace**, séparé du site et de l'Espace Client, pour tes futurs partenaires (closers, créateurs, intégrateurs) :

- **URL :** `http://localhost:3000/partner/`
- **Démo :** `partenaire@demo.com` / `demo123`
- **Ce que ça fait :** calcule et affiche la commission de chaque partenaire à partir des vraies factures clients dans la base de données. Trois statuts honnêtes : *En attente* (le client n'a pas encore payé), *Dû* (le client a payé, le partenaire n'est pas encore réglé), *Versé* (déjà payé).
- **Ce que ça NE fait PAS :** aucun argent ne transite par cette page. C'est un tableau de suivi, pas un système de paiement. Le versement réel se fait par virement bancaire ou MonCash pour l'instant — voir le Manuel Opérationnel pour la suite (Wise/Payoneer) une fois l'agence à l'échelle.
- **Sécurité :** connexion séparée de l'Espace Client (cookie différent), même niveau de protection (mots de passe hashés, verrouillage après 5 échecs, limitation de débit).

**Pour ajouter un vrai partenaire** (au-delà du compte démo) :
```bash
# 1. Ouvre server/create-partner.js, remplis ses infos, puis :
node create-partner.js

# 2. Une fois qu'il a une vraie facture client à son actif, ouvre
#    server/create-commission.js, remplis le code de la facture, puis :
node create-commission.js
```
Chaque partenaire créé ne voit que ses propres commissions — jamais celles des autres.

## Nouveautés — Ingénierie & confiance technique

- **`/contact.html`** : vrai formulaire de contact, connecté à une vraie route API (`POST /api/leads`), stocké dans la base — plus aucun bouton ne renvoie un prospect vers l'écran de connexion client par erreur.
- **`/app/index.html`** reste réservé aux clients existants (lien "Espace Client →" distinct dans chaque pied de page).
- **Démo de chatbot intégrée** sur `/automation.html` : une vraie interface de conversation, avec détection créole/français à la volée. Clairement annoncée comme une simulation scriptée (pas une vraie connexion OpenAI dans ce prototype local) — honnêteté avant tout.
- **Favicon + métadonnées Open Graph** sur toutes les pages (aperçus propres quand un lien est partagé).
- **`robots.txt` + `sitemap.xml`** à la racine du site (pense à mettre le vrai nom de domaine dans `sitemap.xml` une fois en ligne).
- **Page 404 personnalisée**, branchée directement dans le serveur Express.

Les 3 points bloquants de la version précédente sont maintenant résolus :

| Avant | Maintenant |
|---|---|
| Données codées en dur dans un objet `MOCK` | Vraie base de données **JSON persistante** (`server/empire.json`, via lowdb — pas de compilation native), lue via une vraie API |
| Connexion simulée par `localStorage` | Vraie authentification : mot de passe hashé (**bcrypt**) + session sécurisée (**JWT en cookie httpOnly**) |
| Bouton "Télécharger PDF" non connecté | Vraie génération de PDF côté serveur (**pdfkit**), téléchargement réel |

## Installation (une seule fois)

Il te faut [Node.js](https://nodejs.org) installé (n'importe quelle version récente convient — v18 à v24+, testé avec succès sur Debian 12 + Node v24).

```bash
cd project/server
npm install
```

Aucun outil de compilation (build-essential, Xcode, etc.) n'est nécessaire — toutes les dépendances sont en JavaScript pur.

Cette commande télécharge les dépendances (Express, lowdb, bcrypt, JWT, pdfkit — aucune n'a besoin de compiler du code natif). Ça peut prendre 1 à 2 minutes.

## Lancer le site + l'espace client

```bash
cd project/server
npm start
```

Tu verras dans le terminal :
```
Site vitrine   → http://localhost:3000/
Espace Client  → http://localhost:3000/app/
```

Ouvre ces adresses dans ton navigateur. **Un seul serveur fait tourner le site ET l'espace client** — plus besoin d'ouvrir les fichiers HTML directement.

Au tout premier lancement, le fichier `server/empire.json` est créé automatiquement et rempli avec un compte de démonstration.

## Se connecter à l'espace client (démo)

- **E-mail :** `client@demo.com`
- **Mot de passe :** `demo123`

Le mot de passe est stocké **hashé** en base (bcrypt) — même en ouvrant `empire.json`, personne ne peut lire le mot de passe en clair. La session utilise un cookie `httpOnly` signé (JWT), invisible et non modifiable depuis le navigateur — ce n'est plus un simple drapeau `localStorage`.

## Télécharger une facture en PDF

Dans **Espace Client → Facturation**, clique sur "Télécharger PDF" : un vrai fichier PDF est généré à la volée côté serveur (numéro de facture, client, montant, statut) et téléchargé par ton navigateur.

## Réinitialiser les données de démo

```bash
cd project/server
npm run reset-db
npm start
```

Cela supprime `empire.json` ; il sera recréé avec les données de démonstration au prochain démarrage.

## Ajouter un vrai client (au-delà de la démo)

Pour l'instant, la création de compte se fait directement en base (pas d'interface d'inscription — volontaire, puisque c'est toi qui crées les comptes clients après signature). Exemple avec un petit script Node :

```js
// server/create-client.js (à créer si besoin)
const db = require('./db');
const bcrypt = require('bcryptjs');

function nextId(collection) {
  const items = db.get(collection).value();
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

const clientId = nextId('clients');
db.get('clients').push({ id: clientId, name: "Nom de l'entreprise", status: 'active' }).write();

db.get('users').push({
  id: nextId('users'),
  email: 'email@client.com',
  password_hash: bcrypt.hashSync('mot-de-passe-temporaire', 10),
  name: 'Nom du contact',
  client_id: clientId,
}).write();

console.log('Client créé, id =', clientId);
```

Lance-le avec `node server/create-client.js`.

## Sécurité — ce qui est réel vs ce qui reste à faire avant une vraie mise en ligne

**Un point important d'abord :** il n'existe pas de classement mondial "Top des sites les plus sécurisés" — la sécurité n'est pas un score fixe, c'est un processus continu. Ce qui suit est un vrai durcissement, mesurable et vérifiable, pas une promesse marketing.

**Déjà en place :**
- **En-têtes de sécurité (Helmet)** — Content-Security-Policy, protection contre le clickjacking, et autres en-têtes HTTP recommandés par l'OWASP.
- **Limitation de débit (rate limiting)** — connexion limitée à 8 tentatives/15 min par IP, formulaires publics (contact, audit) limités à 20/heure — bloque le brute-force et le spam automatisé.
- **Verrouillage de compte** — après 5 tentatives de connexion échouées, le compte se bloque 15 minutes, même depuis une IP différente à chaque essai.
- **Mots de passe hashés** (bcrypt), jamais stockés en clair.
- **Sessions signées (JWT)** dans un cookie `httpOnly`, `sameSite: strict` — inaccessible en JavaScript, protégé contre le vol de session cross-site.
- **Isolation des données par client** — chaque requête API est filtrée par l'identité de la session, un client ne peut jamais lire les données d'un autre.
- **Limite de taille des requêtes** (100kb) — bloque les tentatives de saturation par payload surdimensionné.
- **Avertissement au démarrage** si `JWT_SECRET` n'a pas été changé de sa valeur par défaut.

**À faire, toi, avant une mise en ligne publique réelle (ça ne se code pas depuis ici) :**
- **HTTPS obligatoire** — via un reverse proxy (Nginx, Caddy) ou un hébergeur qui le gère automatiquement (Vercel, Render, Railway). Sans HTTPS, le cookie `secure` ne s'activera jamais et tes cookies de session pourraient être interceptés sur un réseau non chiffré.
- **`JWT_SECRET` et `STATS_ADMIN_SECRET` réels** — génère de longues chaînes aléatoires (`openssl rand -hex 32` dans un terminal), jamais les valeurs d'exemple.
- **Audit régulier des dépendances** — lance `npm audit` régulièrement une fois en production, et mets à jour les paquets listés comme vulnérables.
- **Sauvegardes régulières** de `server/empire.json` (ou migration vers une vraie base de données gérée si tu passes à l'échelle).
- **Un vrai test d'intrusion** une fois que l'agence gère des données sensibles à plus grande échelle — un freelance en cybersécurité peut auditer ça pour quelques centaines de dollars, largement rentable avant de gérer les données de dizaines de clients.

## Modifier les textes ou les traductions

- Site public : `site/assets/i18n.js`
- Web app : dictionnaire `APP_I18N` dans `webapp/assets/app.js`

## Modifier les données de démonstration

Les données affichées (projets, factures, calendrier, stats du chatbot) viennent maintenant de `server/db.js`, fonction `seed()`. Modifie cette fonction puis lance `npm run reset-db && npm start` pour repartir sur de nouvelles données de test.

## Génération des Fiches de Diagnostic (Pilote Limanet)

Une route dédiée permet de générer et télécharger à la volée les fiches PDF de diagnostic pédagogique pour les établissements scolaires ciblés (Département de l'Artibonite).

### Endpoints disponibles (Méthode `GET`)
- **Collège Faustin 1er :** `http://localhost:3000/api/demo-diagnostic/1`
- **Collège Divine Miséricorde (Jean-Paul II) :** `http://localhost:3000/api/demo-diagnostic/2`
- **Collège Diocésain Saint-Paul :** `http://localhost:3000/api/demo-diagnostic/3`

### Sécurité & Architecture
- **Dépendance utilisée :** `pdfkit` (génération côté serveur sans dépendance externe).
- **Protection :** Protégé par le middleware `generalLimiter` (`/api`), avec validation stricte des identifiants par liste blanche (`Object.freeze`) et assainissement des caractères dans l'en-tête `Content-Disposition`.
- **Conformité :** Aucune donnée nominative d'élève mineur n'est traitée ou stockée.

