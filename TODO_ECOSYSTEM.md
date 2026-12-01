# TODO_ECOSYSTEM — Feuille de route complète

Reconstruit en appliquant 4 angles en même temps : développeur senior (qu'est-ce qui est réellement codé vs juste prévu), entrepreneur d'agence (qu'est-ce qui fait vraiment signer un client), neuromarketing (qu'est-ce qui crée la confiance), finance (qu'est-ce qui protège la marge). Et une lecture honnête de ce qui compte pour 2027, pas une liste de mots à la mode.

---

## 0. Mon avis d'expert, avant la liste

Si je devais résumer tout ce projet en une seule priorité : **le code a de l'avance sur la preuve, pas sur les fonctionnalités.** Ajouter encore des fonctionnalités (section 4) n'augmentera ni ta crédibilité ni ta visibilité — ce qui les augmente, c'est de rendre vraie la SEULE promesse déjà affichée publiquement et pas encore tenue : *"notre IA répond à vos messages WhatsApp"*. C'est l'unique chantier de code qui touche en même temps le marketing (une preuve vérifiable), la finance (un coût maîtrisé par le coupe-circuit budgétaire déjà prêt) et la crédibilité 2027 (les acheteurs de 2027 ne seront plus impressionnés par "on a de l'IA", ils vérifieront si elle répond vraiment, en conditions réelles, dans leur langue).

**Pourquoi ça compte spécifiquement en 2027, pas juste "maintenant"** :
- Le WhatsApp/mobile money restera le canal dominant en Haïti et dans la diaspora — pas un canal secondaire à négliger derrière un site web classique.
- L'IA conversationnelle sera un standard attendu partout d'ici 2027 — la différenciation ne sera plus "on a un chatbot", mais "le nôtre répond correctement, dans la bonne langue, sans halluciner" — donc la qualité et la preuve compteront plus que la quantité de fonctionnalités.
- Les plateformes (Meta, TikTok) renforcent déjà leurs règles de transparence sur le contenu généré par IA — à anticiper dans le plan de viralité des personas, pas à découvrir après coup.
- Le modèle financier le plus solide pour 2027 n'est pas le projet ponctuel, c'est le revenu récurrent (abonnements, facturation à l'usage) — déjà construit — et la marge qu'il protège grâce aux coupe-circuits déjà en place.

---

## 1. Déjà terminé et fonctionnel (base solide, rien à refaire)
Sécurité (Zero-Trust, vault AES-256-GCM, anti-CSRF, audit immuable), CRM/Espace Client complet, Neuro-Closer (agent IA réel sur le site), Gatekeeper IA, RAG documentaire, 4 passerelles de paiement réelles testées, portefeuille interne, facturation à l'usage, multi-tenant marque blanche, A/B testing, blog/SEO, lead magnets, dons, devis configurateur, coffre documentaire, scaling (Redis/cluster/CDN). Détail complet dans l'historique Git — pas répété ici pour rester lisible.

---

## 2. À CODER maintenant — le vrai cœur du MVP crédibilité/visibilité

### 2.1 Fermer l'écart WhatsApp-IA (priorité absolue)
- [ ] Brancher le webhook WhatsApp entrant (déjà reçu, juste stocké aujourd'hui) sur la même logique que le Neuro-Closer : réponse Claude réelle, RAG, `capture_lead`.
- [ ] Commencer sur LE SEUL numéro existant (celui de Zile Group) — PAS le multi-tenant par client pour l'instant, inutile avant qu'un client le demande (voir cahiers des charges déjà écrits pour cette étape future).
- [ ] Brancher `budgetGuard` (portée `agency`, déjà câblée) pour que ce canal ne devienne jamais une fuite de coût.
- [ ] Test réel : message WhatsApp envoyé → réponse IA reçue, dans un délai raisonnable, en créole ET en français selon la langue du message entrant.

### 2.2 Rendre la preuve publique visible dès qu'elle existe
- [ ] Le compteur de stats public (déjà construit) doit pouvoir afficher de nouvelles catégories réelles au fur et à mesure (ex. "packs WhatsApp livrés", "audits gratuits réalisés") — ajouter ces compteurs, pas en inventer la valeur.
- [ ] Interface admin minimale pour ajouter une étude de cas (la table existe, `case_studies`, mais vérifier qu'il y a bien un formulaire admin simple pour la remplir sans écrire du SQL à la main).

### 2.3 Baromètre Digital Haïti — transformer l'honnêteté actuelle en outil de capture
- [ ] Au lieu d'une page qui dit juste "pas encore de classement", ajouter une collecte d'e-mails ("être notifié à la sortie du premier classement") — réutilise l'infra lead déjà existante. Zéro nouvelle dépendance technique.

---

## 3. Déjà codé, attend SEULEMENT des clés API / comptes à créer

C'est la partie que tu as demandée explicitement — rien ci-dessous ne nécessite une ligne de code supplémentaire, seulement un compte et une clé.

| Service | Pourquoi | Compte à créer | Où configurer |
|---|---|---|---|
| Anthropic (Claude) | Tous les agents IA (Neuro-Closer, Gatekeeper, futur WhatsApp) | console.anthropic.com | Variable d'environnement serveur |
| Voyage AI | Recherche vectorielle RAG | voyageai.com | Variable d'environnement serveur |
| SMTP (ex. : un compte Gmail dédié ou un service comme Mailgun/SendGrid) | Tous les e-mails sortants (factures, relances, confirmations) | Selon le fournisseur choisi | Variables SMTP_* |
| Discord (2 webhooks) | Validation humaine des actions pub + des candidatures Gatekeeper | Gratuit, un serveur Discord | Variables DISCORD_*_WEBHOOK |
| Stripe | Paiement carte international | dashboard.stripe.com | Admin → Paramètres de paiement |
| PayPal | Paiement alternatif international | developer.paypal.com | Admin → Paramètres de paiement |
| MonCash (Digicel) | Paiement mobile Haïti | Portail marchand Digicel MonCash | Admin → Paramètres de paiement |
| Natcash | Paiement mobile Haïti (alternatif) | Portail marchand Natcash | Admin → Paramètres de paiement |
| Google (OAuth Business Profile) | Lecture/réponse aux avis clients | console.cloud.google.com, activer l'API Business Profile | Admin → Google Business Profile |
| Meta (WhatsApp Business Cloud API) | Canal WhatsApp — numéro + vérification business | business.facebook.com | Admin → WhatsApp Business |
| Meta (Graph API Ads/Page) | Lecture/action sur les comptes pub clients, publication Facebook | App Meta Business + App Review (`ads_management`, `pages_manage_posts`) | Par client, via le portail ou l'admin |

**Note finance/risque** : ne jamais activer un service en mode production avant d'avoir testé en mode sandbox/bac à sable (Stripe test mode, MonCash sandbox, etc.) — déjà la discipline appliquée jusqu'ici, à garder pour chaque nouvelle activation.

---

## 4. Le reste du backlog — volontairement HORS du MVP

Je les liste parce que tu l'as demandé, mais mon avis d'expert est clair : **n'en coder aucun avant qu'un client réel, payant, le demande explicitement.** Les construire maintenant n'ajoute ni crédibilité ni visibilité — ça ajoute du code non prouvé, ce qui est l'inverse de ce que ce projet a besoin aujourd'hui.

Scoring prédictif de leads, agent SDR, générateur de devis/contrats génériques, assistant CRM conversationnel, les 11 automatisations verticales (e-commerce, immobilier, santé, finance, SaaS, RH, juridique, EdTech, logistique, ONG, B2B2B), email marketing en masse, extension Meta Ads (création de campagnes), génération d'articles par IA, retargeting catalogue, tunnel webinaire, parrainage générique, et les 2 cahiers des charges "agent IA déployé chez le client" (web + WhatsApp multi-tenant) déjà écrits en détail dans leurs propres fichiers.

**Règle de déclenchement** : dès qu'un point de cette section est demandé par au moins 2 clients différents prêts à payer, il repasse en section 2 pour être chiffré et codé — pas avant.
