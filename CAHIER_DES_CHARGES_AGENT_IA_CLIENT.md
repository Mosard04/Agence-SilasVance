# Cahier des charges — Configurer un système agent IA pour un client

## Correction importante avant de commencer
J'ai dit plus tôt que livrer un agent IA à un client était "de la configuration, pas de la construction". En vérifiant le code, c'est vrai pour UN cas et faux pour l'autre. Il faut distinguer les deux avant de vendre quoi que ce soit, pour ne jamais promettre au client plus que ce qui est réellement livrable aujourd'hui.

- **Le Neuro-Closer existant est une instance unique**, câblée pour le site de Zile Group lui-même — il n'est pas construit pour être dupliqué automatiquement sur le site d'un client avec sa propre marque.
- **Le WhatsApp Business connecté aujourd'hui utilise un seul numéro et une seule clé** — celle de Zile Group. Il n'y a pas encore de mécanisme pour qu'un client utilise SON PROPRE numéro WhatsApp à travers la plateforme.
- **Le système multi-tenant qui existe (table `agencies`)** a été construit pour qu'une autre AGENCE puisse louer toute la plateforme en marque blanche — pas pour donner à un client individuel (comme YSI ou Limanet) son propre agent isolé sur son propre site.

Donc : il y a deux offres réellement différentes, avec deux niveaux d'effort différents. Ne jamais les confondre devant un client.

---

## OPTION A — Ce qu'on peut vendre et livrer AUJOURD'HUI, sans développement

**Ce qu'on vend réellement** : la gestion de leads et le suivi client PAR Zile Group, via les outils déjà construits — pas un agent déployé sur le site ou le WhatsApp du client. Le client voit le résultat (ses leads qualifiés, son suivi, ses documents) dans son Espace Client, mais l'agent qui travaille reste du côté de Zile.

### Étapes de configuration (vraie config, pas de code)
1. Créer le client dans le CRM (`clients`, déjà rattaché à l'agence "Zile Group" par défaut).
2. Appliquer le blueprint sectoriel correspondant (ex. : "educatif" pour Limanet, "immobilier" pour YSI) — un clic dans l'admin, génère projets/livrables/calendrier de départ.
3. Ingérer les documents du client dans la base de connaissances RAG (brochures, grille de prix, FAQ) pour que les réponses données aux leads de ce client soient informées par ses vrais documents.
4. Configurer le PDF de diagnostic personnalisé et le calendrier de rendez-vous pour ce client.
5. Montrer au client son Espace Client (projets, facturation, documents) — c'est ici que la valeur devient visible pour lui.

### Limite à annoncer clairement au client
"On qualifie et on suit vos prospects avec notre système, vous voyez tout dans votre espace client" — PAS "vous aurez votre propre chatbot sur votre site" ou "votre propre numéro WhatsApp IA", tant que l'Option B n'est pas construite.

---

## OPTION B — Ce qui demande un vrai développement (projet, pas configuration)

**Ce qu'on vendrait** : un agent IA qui tourne directement sur le site ou le WhatsApp DU CLIENT, avec sa propre marque, ses propres identifiants, isolé des autres clients.

### Ce qu'il faudrait construire (scope réel, à chiffrer avant de vendre)
1. **Identifiants WhatsApp par client** — aujourd'hui `secretsStore` stocke un seul jeu de clés WhatsApp global ; il faudrait les stocker par client/tenant et router le webhook entrant vers le bon agent selon le numéro de destination.
2. **Génération du system prompt par client** — un gabarit qui prend le secteur, la marque, le ton du client (sur le modèle du prompt déjà écrit pour le Neuro-Closer) au lieu d'un prompt unique codé en dur.
3. **Un widget de chat embeddable** sur le site du client (aujourd'hui, le Neuro-Closer n'existe que sur le site de Zile Group).
4. **Isolation des données par client** — en partie déjà là via `agency_id` dans le système Mastra/RAG, mais à étendre si on veut vraiment un agent autonome par client plutôt que par agence entière.
5. **Facturation associée** — l'infrastructure de facturation à l'usage existe déjà (#52), donc cette partie n'est pas à reconstruire, juste à relier.

### Ce que ça veut dire concrètement pour toi
Ne vends jamais l'Option B à un client avant de l'avoir fait développer — ce serait promettre quelque chose qui n'existe pas encore. Si un client comme Limanet ou YSI demande explicitement "je veux mon propre agent sur mon site", la bonne réponse honnête est :

> "C'est possible, mais c'est un projet de développement à part, qu'on chiffre séparément — ce qu'on peut démarrer tout de suite, c'est qu'on gère la qualification de vos prospects avec notre propre système en attendant."

---

## Résumé pour la vente
- **Vendre maintenant** → Option A, présentée comme un service de gestion de leads/CRM, livrable en quelques jours, sans embauche ni développement.
- **Vendre plus tard, comme un vrai projet payant séparé** → Option B, si un client le demande explicitement et est prêt à payer un développement sur-mesure — jamais inclus par défaut dans un audit gratuit ou un pack de démarrage.
