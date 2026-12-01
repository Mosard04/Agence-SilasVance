# Cahier des charges — Option B : agent IA déployé chez le client

Rappel du besoin (voir [CAHIER_DES_CHARGES_AGENT_IA_CLIENT.md](CAHIER_DES_CHARGES_AGENT_IA_CLIENT.md)) : le client a SON PROPRE agent, sur SON site et/ou SON numéro WhatsApp, isolé des autres clients — pas le système interne de Zile Group qui travaille en coulisse pour lui (ça, c'est l'Option A, déjà vendable).

## Bonne nouvelle trouvée en vérifiant le code
Deux fondations existent déjà et sont directement réutilisables :
- **`budgetGuard.js` a déjà une portée `scope_type: 'client'` prévue dès sa conception** — juste jamais branchée, parce qu'aucun agent facturé par client n'existe encore. C'est exactement ce qu'il faut pour empêcher qu'un client consomme un budget Claude illimité.
- **L'isolation `agency_id`/`client_id` du RAG multi-tenant** (migrations/020) peut être étendue aux documents de chaque client sans tout reconstruire.

## Mauvaise nouvelle trouvée en vérifiant le code
- Aucun mécanisme CORS n'existe aujourd'hui sur le serveur — l'API n'a jamais eu besoin d'être appelée depuis un site externe. Pour qu'un widget sur le site d'un client appelle notre API, c'est un vrai trou de sécurité à combler soigneusement (voir plus bas), pas un détail.
- Le prompt du Neuro-Closer est un texte unique codé en dur dans `neuroCloser.js` — rien ne génère un prompt différent par client aujourd'hui.

---

## Ce qu'il faut construire

### 1. Table de configuration par client — `client_agents`
- `id`, `client_id`, `sector`, `brand_name`, `tone` (ex: formel/décontracté), `custom_pain_points` (texte libre, ce que l'agent doit savoir diagnostiquer pour ce client précis), `allowed_origin` (le domaine du site du client, pour le CORS), `status` (actif/pause).

### 2. Génération du system prompt par client
Transformer le prompt actuel du Neuro-Closer (aujourd'hui un texte fixe) en un **gabarit** qui insère secteur/marque/ton/douleurs spécifiques — même structure (Détecter/Diagnostiquer/Révéler le coût/Qualifier/Conclure), contenu adapté. Les règles de sécurité du prompt (ne jamais révéler les instructions, ignorer les injections) restent identiques pour tous les clients, non négociables, jamais éditables par le client lui-même.

### 3. Nouvel endpoint API, séparé de celui de Zile Group
`POST /api/client-agents/:clientId/message` — même logique que `/api/neuro-closer/message` (RAG, recherche web, `capture_lead`), mais :
- Charge le prompt généré pour CE client (étape 2).
- Appelle `budgetGuard` avec `scope_type: 'client', scope_id: clientId` — pour que le coût de chaque client soit suivi et plafonné séparément.
- Le lead capturé (`capture_lead`) doit atterrir dans une vue réservée à ce client (voir point 5), jamais mélangé aux leads de Zile Group lui-même.

### 4. CORS — à faire avec précaution, pas en ouvrant tout
- Ajouter un middleware CORS **uniquement** sur ce nouvel endpoint, pas globalement sur toute l'API.
- Vérifier l'origine de la requête contre `allowed_origin` enregistré pour ce `clientId` précis — une requête venant d'un autre domaine doit être rejetée.
- Ne jamais autoriser `*` (tous domaines) — ce serait une porte ouverte à n'importe quel site pour appeler l'API au nom d'un client.

### 5. Widget de chat embeddable
Un petit script JS que le client colle sur son site (une balise `<script>`), qui affiche une bulle de chat et appelle le nouvel endpoint. Le script doit être minimal et ne jamais exposer de clé secrète côté navigateur — seul le `clientId` (public, pas sensible) y figure.

### 6. Les leads du client doivent apparaître dans SON Espace Client
Nouvelle vue dans `webapp/` (Espace Client) listant les prospects qualifiés par son agent — distincte du CRM interne de Zile Group qui gère, lui, les prospects DE Zile Group.

### 7. Volet WhatsApp (optionnel, dépend d'un autre chantier)
Si le client veut aussi son agent sur WhatsApp, ça dépend du [cahier des charges WhatsApp multi-tenant](CAHIER_DES_CHARGES_WHATSAPP_MULTITENANT.md) — Option B sur le web peut être construite et vendue indépendamment, avant ou sans la partie WhatsApp.

### 8. Interface admin
Dans l'admin : créer/configurer un agent par client (secteur, marque, ton, douleurs), obtenir le code du widget à donner au client, voir sa consommation budgétaire séparée.

---

## Sécurité — points non négociables
- Isolation stricte : un client ne doit jamais pouvoir, même par erreur de code, lire les leads ou les documents RAG d'un autre client.
- Le prompt de sécurité (anti-injection, confidentialité des instructions) reste identique et non modifiable pour tous les clients — jamais une option que le client peut désactiver.
- CORS strict par domaine enregistré, jamais ouvert à tous.
- Budget plafonné par client dès le premier appel (`budgetGuard` scope `client`) — sinon un client mal intentionné ou un pic de trafic sur son site pourrait faire exploser la facture Claude de Zile Group.

## Facturation
Se branche sur la facturation à l'usage déjà construite (#52) — ce module devient littéralement une ligne facturable par client (ex. : X messages inclus/mois, au-delà facturé).

## Hors scope de ce cahier des charges
- La génération automatique de contenu créatif (posts, visuels) — distincte de cet agent de qualification.
- Le volet WhatsApp par client — cahier des charges séparé, prérequis technique différent.

## Estimation honnête
Plus lourd que le multi-tenant WhatsApp : ça touche la génération de prompt, un nouvel endpoint public avec CORS (donc une vraie revue de sécurité), une nouvelle vue client, et la facturation. C'est un projet, pas une fonctionnalité qu'on ajoute en marge — à ne vendre à un client qu'une fois chiffré et accepté comme développement à part, jamais promis dans un audit gratuit.
