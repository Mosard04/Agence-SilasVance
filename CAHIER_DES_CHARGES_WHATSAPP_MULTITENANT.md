# Cahier des charges — WhatsApp multi-tenant (un numéro par client)

## État actuel (vérifié dans le code, pour ne rien promettre à tort)
- `whatsapp_messages` (migrations/038) est une table **globale**, sans colonne client — tous les messages, de tous les numéros, tombent au même endroit.
- `secretsStore` ne stocke **qu'un seul jeu de clés** (`whatsapp_access_token`, `whatsapp_phone_number_id`, `whatsapp_verify_token`, `whatsapp_app_secret`) — celui de Zile Group.
- Le webhook (`server.js`, `/api/webhooks/whatsapp`) vérifie la signature avec **cet unique secret** et accepte tous les messages entrants sans savoir à quel client ils appartiennent.
- Conclusion : aujourd'hui, un seul numéro WhatsApp peut fonctionner sur toute la plateforme — celui de Zile Group. Rien n'achemine un message vers "le bon client".

---

## Décision à prendre AVANT de construire quoi que ce soit : comment Meta voit les choses

C'est le point le plus important de ce cahier des charges — il change toute l'architecture derrière, et ce n'est pas un choix technique anodin, c'est un choix qui dépend de Meta, pas seulement de nous.

### Chemin A — Chaque client garde son propre compte développeur Meta
Le client crée sa propre app Meta Business, nous donne son `access_token` et son `phone_number_id`. Simple à mettre en place, mais :
- Chaque client a sa propre app → sa propre clé de signature (`app_secret`) → **il faudrait un webhook séparé par client**, ou une logique qui essaie plusieurs secrets jusqu'à trouver celui qui valide la signature (fragile, pas une pratique propre).
- Chaque client doit faire sa propre vérification d'entreprise auprès de Meta — lent, et dépend de leur propre sérieux administratif.

### Chemin B — Zile Group devient "Tech Provider" / Solution Partner Meta (la vraie méthode des plateformes qui font ça à l'échelle)
Un seul compte Meta Business (celui de Zile Group) gère plusieurs numéros WhatsApp de clients différents (chacun avec son propre `phone_number_id`, mais sous la même app, donc le même `app_secret`). L'onboarding de chaque client se fait via le flux "Embedded Signup" de Meta.
- Avantage : un seul webhook, une seule vérification de signature, routage propre par `phone_number_id`.
- Inconvénient : demande une démarche d'enregistrement auprès de Meta en tant que fournisseur technique — un délai et une validation externes, pas juste du code.

**Recommandation** : viser le Chemin B à terme (c'est la bonne architecture), mais commencer l'implémentation technique de façon à ce qu'elle marche aussi avec le Chemin A en attendant la validation Meta — la partie "routage par numéro" ci-dessous est utile dans les deux cas.

---

## Modèle de données à construire

Nouvelle table `whatsapp_accounts` (un par client qui a son propre numéro) :
- `id`, `client_id` (référence `clients`)
- `phone_number_id` (clé de routage — unique par numéro WhatsApp réel)
- `access_token_secret_ref` (jamais la clé en clair, via `vault`/`secretsStore`, comme le reste de la plateforme)
- `display_name`, `status` (actif/en attente de vérification/suspendu)

`whatsapp_messages` doit gagner une colonne `whatsapp_account_id` (ou `client_id`), remplie en retrouvant le compte correspondant au `phone_number_id` reçu dans le webhook — **avant** d'insérer le message, pas après.

---

## Changements au webhook (`server.js`)

1. À la réception d'un message entrant, lire `value.metadata.phone_number_id` du payload Meta (déjà présent dans la charge utile actuelle, juste jamais utilisé pour router).
2. Chercher dans `whatsapp_accounts` quel client possède ce `phone_number_id`.
3. Si aucun client trouvé → rejeter ou logger comme anomalie (ne jamais stocker un message sans savoir à qui il appartient).
4. Si trouvé → insérer le message avec le bon `client_id`, et c'est seulement à partir de là qu'on peut envisager de brancher un agent de réponse automatique (voir le cahier des charges précédent, Option B).

## Changements à l'envoi de message (`lib/whatsapp.js`)

`sendTextMessage` doit désormais prendre en paramètre QUEL compte envoie (donc quel `access_token`/`phone_number_id` utiliser), au lieu de lire un seul jeu de clés globales.

---

## Interface admin à ajouter

Dans la section "WhatsApp Business" déjà existante de l'admin : remplacer le formulaire unique de clés par une liste "un compte WhatsApp par client", avec possibilité d'ajouter/retirer un numéro par client, et de voir les messages filtrés par client (pas un flux global mélangé).

---

## Sécurité et isolation (même discipline que le reste de la plateforme)

- Chaque `access_token` reste chiffré via `vault`/`secretsStore`, jamais en clair en base.
- Un client ne doit jamais pouvoir voir les messages d'un autre — même logique d'isolation déjà appliquée au RAG multi-tenant (`agency_id`/`client_id` dans `mastra_rag_documents`).
- La vérification de signature reste globale (un seul `app_secret`) si on suit le Chemin B — c'est justement ce qui simplifie la sécurité par rapport au Chemin A.

---

## Facturation

Rien à construire ici — la facturation à l'usage existe déjà (#52). Il faudra juste décider si "un numéro WhatsApp connecté" devient une ligne facturable par client, une fois cette fonctionnalité construite.

---

## Hors scope de ce cahier des charges (à traiter séparément)
- La réponse automatique par IA sur ces messages (c'est le cahier des charges précédent, Option B — distinct de "avoir son propre numéro").
- La publication Instagram/Facebook par client (même logique de multi-compte à prévoir plus tard, pas incluse ici).

## Estimation honnête
C'est un vrai projet de développement de taille moyenne (nouvelle table, refonte du webhook et de l'envoi, nouvelle UI admin), pas une configuration — et le Chemin B dépend d'une validation Meta hors de notre contrôle, donc le délai réel n'est pas garanti uniquement par le travail de code.
