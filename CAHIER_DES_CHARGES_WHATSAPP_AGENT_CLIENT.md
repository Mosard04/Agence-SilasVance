# Cahier des charges — Agent IA sur le WhatsApp du client

Ce document est le pont entre les deux cahiers des charges précédents — il ne les remplace pas, il suppose qu'ils existent déjà :
- [CAHIER_DES_CHARGES_WHATSAPP_MULTITENANT.md](CAHIER_DES_CHARGES_WHATSAPP_MULTITENANT.md) — donne à chaque client son propre numéro WhatsApp routé correctement.
- [CAHIER_DES_CHARGES_AGENT_IA_OPTION_B.md](CAHIER_DES_CHARGES_AGENT_IA_OPTION_B.md) — donne à chaque client son propre agent configuré (prompt, RAG, budget).

**Sans ces deux fondations construites, ce document n'est pas réalisable** — il décrit uniquement comment les relier pour que le numéro WhatsApp du client soit répondu automatiquement par SON agent, au lieu d'être juste stocké sans réponse (le problème identifié dès le début de cette conversation).

---

## Le flux complet à construire

1. Message entrant sur le numéro du client → le webhook reçoit le `phone_number_id` → recherche dans `whatsapp_accounts` quel `client_id` possède ce numéro.
2. `client_id` trouvé → charger la configuration de `client_agents` pour ce client (secteur, marque, ton, douleurs).
3. Générer la réponse via Claude, avec :
   - Le prompt gabarit de ce client (même moteur que l'Option B web, réutilisé ici).
   - `budgetGuard` en portée `client` (déjà prêt dans le code, juste à appeler ici aussi).
   - Le RAG scopé à ce client (ses documents, pas ceux d'un autre).
4. Envoyer la réponse via `lib/whatsapp.js`, mais avec le token/numéro DE CE CLIENT (pas celui de Zile Group) — nécessite la fonction d'envoi déjà repensée dans le cahier des charges multi-tenant.
5. Le lead capturé (`capture_lead`) et l'historique de conversation apparaissent dans l'Espace Client DE CE CLIENT, jamais mélangés à ceux d'un autre client ni à ceux de Zile Group.

---

## Ce qui est spécifique à WhatsApp (et absent du volet web)

### La fenêtre de 24 heures de Meta
Meta impose qu'on ne peut répondre librement (texte libre) à un client **que dans les 24h après son dernier message**. Passé ce délai, il faut un "message template" pré-approuvé par Meta pour relancer la conversation. **Rien de tout ça n'existe dans `lib/whatsapp.js` aujourd'hui** — seul l'envoi de texte libre est codé. Si l'agent doit relancer un prospect après 24h d'inactivité, ça demande un système de templates à faire approuver par Meta, en plus du code.

### Continuité de conversation sans session de navigateur
Sur le web, une conversation est liée à une session de navigateur (cookie). Sur WhatsApp, il n'y a que le numéro de téléphone (`from_number`) et le client. Il faut reconstituer l'historique de conversation à partir de `whatsapp_messages` filtré par `from_number` + `client_id`, pas par une session comme le Neuro-Closer web actuel.

### Bilinguisme créole/français
Le site promet déjà publiquement : *"Le créole haïtien courant est nativement pris en charge, pas une traduction automatique du français."* Le prompt gabarit par client doit respecter ça nativement — s'assurer que cette promesse reste vraie pour chaque client, pas seulement testée une fois sur Zile Group lui-même.

### Limites de débit WhatsApp par client
L'API WhatsApp Cloud impose ses propres limites d'envoi selon la qualité et l'historique du numéro (un numéro neuf a des limites basses, qui augmentent avec le temps). Un pic de messages pour un client ne doit jamais faire planter l'envoi pour un autre — à tester numéro par numéro, pas seulement en théorie.

### Escalade humaine
Même principe que les agents déjà en service (Discord HITL du Gatekeeper) : si l'agent ne sait pas répondre ou si le prospect demande explicitement un humain, il doit pouvoir signaler ça — au client lui-même (pas à Zile Group, puisque c'est son prospect) — plutôt que de laisser l'agent improviser une réponse incertaine.

---

## Sécurité et isolation
Même discipline que les deux cahiers des charges précédents, rien de nouveau à inventer ici : isolation stricte par client, budget plafonné par client, prompt de sécurité non modifiable par le client.

## Facturation
Chaque message envoyé/reçu par l'agent d'un client peut devenir une ligne d'usage facturable (#52) — distincte du simple "numéro WhatsApp connecté" déjà prévu dans le cahier des charges multi-tenant.

## Hors scope de ce document
- La connexion du numéro WhatsApp du client — cahier des charges multi-tenant.
- La génération du prompt et la configuration de l'agent — cahier des charges Option B.
- Les templates de message Meta pré-approuvés — à spécifier séparément si le besoin de relance après 24h se confirme avec un vrai client.

## Estimation honnête
Ce document est la couche la plus fine des trois (le "pont"), mais il ne peut être construit qu'une fois les deux autres terminés — et il ajoute une vraie contrainte externe (la fenêtre de 24h et les templates Meta) qui demande une démarche d'approbation, pas seulement du code. Ne jamais vendre cette brique à un client avant que les trois morceaux soient réellement assemblés et testés avec un vrai numéro.
