# Zile Group — Site + Espace Client (avec vrai backend)

```
project/
├── site/       → Site vitrine public (accueil, /marketing, /automation) — FR/EN/ES
├── webapp/     → Espace Client (portail) — FR/EN/ES, branché sur une vraie API
├── admin/      → Espace Admin (tableau de bord interne, chemin discret — voir ADMIN_SECRET_PATH)
├── partner/    → Espace Partenaire (suivi des commissions)
├── deploy/     → Config Nginx (load balancer / reverse proxy) + notes CDN
└── server/     → Backend Node.js/Express + PostgreSQL (Argon2id, migrations SQL) + agents Mastra + génération de PDF
```

> **Note :** le backend tourne sur **PostgreSQL** (plus de lowdb/JSON — voir la section Déploiement ci-dessous pour l'installation complète). Les mots de passe sont hashés avec **Argon2id**, les sessions sont signées en **JWT**.

## Nouveauté — Dépôt vidéo (monteurs/partenaires → validation → publication)

- **Où les partenaires envoient leurs vidéos :** onglet "Vidéos" dans `/partner/dashboard.html` — formulaire d'upload (300MB max, formats vidéo courants), avec client, description et plateforme visée.
- **Où tu supervises :** onglet "Vidéothèque" dans `/admin/dashboard.html` — tu vois toutes les vidéos soumises, tu peux les visionner, et faire avancer leur statut : *Soumis → En révision → Approuvé → Publié* (ou Rejeté).
- **Important, honnêtement :** ce système gère la **soumission et la validation en interne** — il ne publie **pas automatiquement** sur Instagram/TikTok/Facebook. Une vraie publication automatique nécessite de connecter les vraies API de chaque réseau (Meta Graph API, TikTok API), ce qui demande un compte développeur approuvé par chaque plateforme — une démarche à faire toi-même, comme pour Airtable ou Wise. Pour l'instant, "Publié" veut dire "approuvé et prêt, à publier manuellement ou via l'outil de programmation que tu utilises déjà."
- Les fichiers vidéo sont stockés localement dans `server/uploads/videos/` — pense à les sauvegarder régulièrement (ce dossier n'est pas couvert par les sauvegardes `pg_dump` de la base de données).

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
| Données codées en dur dans un objet `MOCK` | Vraie base de données **PostgreSQL**, lue via une vraie API |
| Connexion simulée par `localStorage` | Vraie authentification : mot de passe hashé (**Argon2id**) + session sécurisée (**JWT en cookie httpOnly**) |
| Bouton "Télécharger PDF" non connecté | Vraie génération de PDF côté serveur (**pdfkit**), téléchargement réel |

## Installation en local (une seule fois)

Prérequis : [Node.js](https://nodejs.org) (v18+) et [PostgreSQL](https://www.postgresql.org/download/) installés localement, ou l'accès à une base Postgres gérée (Neon, Supabase...).

```bash
cd server
npm install
cp .env.example .env
```

Remplis `.env` (voir les commentaires de chaque variable dans le fichier) — au minimum `DATABASE_URL`, `JWT_SECRET` et `VAULT_KEYS` pour démarrer en local. Les autres variables (Anthropic, Voyage, Discord, Redis, Meta Ads...) sont optionnelles : le serveur démarre et fonctionne sans elles, avec juste un avertissement au lancement indiquant la fonctionnalité correspondante désactivée.

Crée la base et applique les migrations dans l'ordre (chaque fichier est idempotent dans la mesure du possible, mais l'ordre numérique compte — certaines migrations dépendent des tables créées par les précédentes) :

```bash
createdb zile_group   # ou crée la base depuis le tableau de bord de ton hébergeur cloud
for f in migrations/*.sql; do
  echo "→ $f"
  psql "$DATABASE_URL" -f "$f" || break
done
```

**pgvector** (extension PostgreSQL, requise par le RAG documentaire et les agents Mastra — migration `020_mastra_multitenant.sql`) : si `CREATE EXTENSION vector` échoue, installe le paquet système d'abord (`sudo apt install postgresql-16-pgvector`, numéro de version à adapter, ou compile depuis [github.com/pgvector/pgvector](https://github.com/pgvector/pgvector)), puis relance la migration 020. Le reste du serveur fonctionne normalement sans pgvector — seule l'ingestion RAG échoue proprement avec un message explicite.

Importe les données de démonstration (comptes client/partenaire de test) :

```bash
node migrate-to-postgres.js
```

## Lancer le serveur

```bash
cd server
npm start
```

Tu verras dans le terminal :
```
Site vitrine      → http://localhost:3000/
Espace Client     → http://localhost:3000/app/
Espace Partenaire → http://localhost:3000/partner/
Espace Admin      → http://localhost:3000/admin/
```

**Un seul serveur fait tourner le site, l'espace client, l'espace partenaire ET l'espace admin.**

## Déploiement en production

1. **Base de données** : une instance PostgreSQL gérée (Neon, Supabase, RDS...) ou un serveur dédié — colle la chaîne de connexion réelle dans `DATABASE_URL`. Applique les migrations (voir ci-dessus) contre cette base avant le premier démarrage.
2. **Variables d'environnement critiques à changer** (jamais les valeurs d'exemple) :
   - `JWT_SECRET` et `VAULT_KEYS` : `openssl rand -hex 32` pour chacune.
   - `ADMIN_SECRET_PATH` : un chemin aléatoire (`openssl rand -hex 4`) au lieu de `/admin` — pense à reporter la même valeur dans `admin/assets/admin.js` et `site/assets/zile-nav.js` (pas d'étape de build dans ce projet, les deux fichiers doivent être modifiés à la main).
   - `PUBLIC_BASE_URL` : ton vrai nom de domaine (sinon les liens Discord HITL pointent vers localhost).
   - `STATS_ADMIN_SECRET` : un secret long et unique.
3. **HTTPS obligatoire** : termine le TLS en amont du serveur Node (reverse proxy Nginx/Caddy avec Let's Encrypt, ou un hébergeur qui le gère automatiquement). Sans HTTPS, le cookie de session `secure` ne s'active jamais.
4. **Process manager + scaling multi-cœurs** (optionnel mais recommandé) : `npm run start:cluster` au lieu de `npm start` lance un worker Node par cœur CPU avec redémarrage automatique en cas de crash (voir `server/cluster.js`). Réglable via `WEB_CONCURRENCY` et `PGPOOL_MAX` (voir `.env.example`).
5. **Nginx devant le(s) worker(s)** : config prête à l'emploi dans [`deploy/nginx.conf`](deploy/nginx.conf) — reverse proxy + health check (`/healthz`) + répartition de charge si tu scales sur plusieurs machines.
6. **Redis (optionnel, recommandé dès plusieurs workers/machines)** : sans `REDIS_URL`, le cache et le rate limiting tournent en mémoire par processus (cohérent sur une seule machine mono-worker, mais chaque worker/machine aurait sinon ses propres compteurs séparés). Avec `REDIS_URL` défini, cache et anti-abus deviennent partagés automatiquement, sans changement de code.
7. **CDN (optionnel)** : voir [`deploy/CDN.md`](deploy/CDN.md) pour la mise en place Cloudflare (gratuite, ~10 min) — les en-têtes `Cache-Control` sont déjà corrects côté code, rien à faire d'autre que brancher le DNS.
8. **Première connexion admin** : `admin@zilegroup.com` / `ChangeMoiVite123` sur `/{ADMIN_SECRET_PATH}/` — **change ce mot de passe immédiatement** (onglet "Sécurité" du tableau de bord).
9. **Agences Mastra locataires** (optionnel, seulement si tu utilises le RAG/agents multi-agences) : se créent directement depuis l'onglet admin "Agences (Mastra)" — la clé API en clair n'est affichée qu'une seule fois à la création, copie-la immédiatement.
10. **Sauvegardes régulières** de la base PostgreSQL (`pg_dump`) — c'est désormais la seule source de vérité, il n'y a plus de fichier JSON à sauvegarder.

## Se connecter à l'espace client (démo)

- **E-mail :** `client@demo.com`
- **Mot de passe :** `demo123`

Le mot de passe est stocké **hashé** en base (Argon2id), jamais en clair. La session utilise un cookie `httpOnly` signé (JWT), `sameSite: strict`, invisible et non modifiable depuis le navigateur.

## Télécharger une facture en PDF

Dans **Espace Client → Facturation**, clique sur "Télécharger PDF" : un vrai fichier PDF est généré à la volée côté serveur (numéro de facture, client, montant, statut) et téléchargé par ton navigateur.

## Réinitialiser les données de démo

Il n'y a plus de script `reset-db` (ça supprimait le fichier JSON lowdb, qui n'existe plus). Pour repartir sur une base neuve : supprime et recrée la base PostgreSQL, puis rejoue les migrations et l'import de données de démo (voir "Installation en local" ci-dessus) :

```bash
dropdb zile_group && createdb zile_group
for f in server/migrations/*.sql; do psql "$DATABASE_URL" -f "$f" || break; done
node server/migrate-to-postgres.js
```

## Ajouter un vrai client (au-delà de la démo)

Depuis l'**Espace Admin → onglet "Clients"** : formulaire de création (nom, email, mot de passe temporaire, agence) — le client peut se connecter immédiatement sur `/app/`. Aucun script à lancer à la main.

## Sécurité — ce qui est réel vs ce qui reste à faire avant une vraie mise en ligne

**Un point important d'abord :** il n'existe pas de classement mondial "Top des sites les plus sécurisés" — la sécurité n'est pas un score fixe, c'est un processus continu. Ce qui suit est un vrai durcissement, mesurable et vérifiable, pas une promesse marketing.

**Déjà en place :**
- **En-têtes de sécurité (Helmet)** — Content-Security-Policy, protection contre le clickjacking, et autres en-têtes HTTP recommandés par l'OWASP.
- **Limitation de débit (rate limiting)** — connexion limitée à 8 tentatives/15 min par IP, formulaires publics (contact, audit) limités à 20/heure — bloque le brute-force et le spam automatisé.
- **Verrouillage de compte** — après 5 tentatives de connexion échouées, le compte se bloque 15 minutes, même depuis une IP différente à chaque essai.
- **Mots de passe hashés** (Argon2id), jamais stockés en clair.
- **Sessions signées (JWT)** dans un cookie `httpOnly`, `sameSite: strict` — inaccessible en JavaScript, protégé contre le vol de session cross-site.
- **Isolation des données par client** — chaque requête API est filtrée par l'identité de la session, un client ne peut jamais lire les données d'un autre.
- **Limite de taille des requêtes** (100kb) — bloque les tentatives de saturation par payload surdimensionné.
- **Avertissement au démarrage** si `JWT_SECRET` n'a pas été changé de sa valeur par défaut.

**À faire, toi, avant une mise en ligne publique réelle (ça ne se code pas depuis ici) :**
- **HTTPS obligatoire** — via un reverse proxy (Nginx, Caddy) ou un hébergeur qui le gère automatiquement (Vercel, Render, Railway). Sans HTTPS, le cookie `secure` ne s'activera jamais et tes cookies de session pourraient être interceptés sur un réseau non chiffré.
- **`JWT_SECRET` et `STATS_ADMIN_SECRET` réels** — génère de longues chaînes aléatoires (`openssl rand -hex 32` dans un terminal), jamais les valeurs d'exemple.
- **Audit régulier des dépendances** — lance `npm audit` régulièrement une fois en production, et mets à jour les paquets listés comme vulnérables.
- **Sauvegardes régulières** de la base PostgreSQL (`pg_dump`) — voir aussi la section Déploiement plus haut.
- **Un vrai test d'intrusion** une fois que l'agence gère des données sensibles à plus grande échelle — un freelance en cybersécurité peut auditer ça pour quelques centaines de dollars, largement rentable avant de gérer les données de dizaines de clients.

## Modifier les textes ou les traductions

- Site public : `site/assets/i18n.js`
- Web app : dictionnaire `APP_I18N` dans `webapp/assets/app.js`

## Modifier les données de démonstration

Les données de démonstration viennent de `server/migrate-to-postgres.js`. Modifie ce script puis rejoue-le (voir "Réinitialiser les données de démo" ci-dessus) pour repartir sur de nouvelles données de test.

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

