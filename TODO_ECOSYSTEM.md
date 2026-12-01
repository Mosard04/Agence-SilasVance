# TODO_ECOSYSTEM — Feuille de route active

Les anciennes fonctionnalités en attente (scoring prédictif, agent SDR, générateurs génériques, les 11 automatisations verticales, email marketing en masse, extension Meta Ads, génération de blog par IA, retargeting catalogue, tunnel webinaire, parrainage, et les cahiers des charges "agent IA déployé chez le client") sont retirées de ce fichier — elles restent documentées dans leurs propres fichiers (`CAHIER_DES_CHARGES_*.md`) et dans l'historique Git si elles redeviennent pertinentes un jour. Ce document ne contient maintenant que ce sur quoi on avance réellement.

---

## 0. Priorité absolue

**Fermer l'écart WhatsApp-IA.** Le site promet déjà "notre IA répond à vos messages WhatsApp" — ce n'est pas encore vrai (les messages entrants sont juste stockés aujourd'hui). C'est le seul chantier qui touche en même temps la crédibilité, la preuve vérifiable et la promesse déjà publique. Tout le reste de ce fichier est secondaire par rapport à ce point.

---

## 1. Déjà terminé et fonctionnel (base solide)
Sécurité (Zero-Trust, vault AES-256-GCM, anti-CSRF, audit immuable), CRM/Espace Client complet, Neuro-Closer (agent IA réel sur le site), Gatekeeper IA, RAG documentaire, 4 passerelles de paiement réelles testées, portefeuille interne, facturation à l'usage, multi-tenant marque blanche, A/B testing, blog/SEO, lead magnets, dons, devis configurateur, coffre documentaire, scaling (Redis/cluster/CDN).

---

## 2. À coder maintenant

### 2.1 Fermer l'écart WhatsApp-IA
- [ ] Brancher le webhook WhatsApp entrant (déjà reçu, juste stocké aujourd'hui) sur la même logique que le Neuro-Closer : réponse Claude réelle, RAG, `capture_lead`.
- [ ] Un seul numéro pour l'instant (celui de Zile Group) — pas de multi-tenant par client avant qu'un client le demande.
- [ ] Brancher `budgetGuard` (portée `agency`, déjà câblée) pour que ce canal reste sous contrôle de coût.
- [ ] Test réel : message WhatsApp envoyé → réponse IA reçue, en créole ET en français selon la langue du message entrant.

### 2.2 Rendre la preuve publique visible dès qu'elle existe
- [ ] Ajouter de nouvelles catégories réelles au compteur de stats public (ex. "packs WhatsApp livrés", "audits gratuits réalisés").
- [ ] Vérifier/ajouter un formulaire admin simple pour remplir une étude de cas (`case_studies`) sans écrire du SQL à la main.

### 2.3 Baromètre Digital Haïti
- [ ] Remplacer "pas encore de classement" par une collecte d'e-mails ("être notifié à la sortie du premier classement") — réutilise l'infra lead déjà existante.

---

## 3. Déjà codé, attend seulement des clés API / comptes à créer

| Service | Pourquoi | Compte à créer | Où configurer |
|---|---|---|---|
| Anthropic (Claude) | Tous les agents IA (Neuro-Closer, Gatekeeper, futur WhatsApp) | console.anthropic.com | Variable d'environnement serveur |
| Voyage AI | Recherche vectorielle RAG | voyageai.com | Variable d'environnement serveur |
| SMTP (Gmail dédié, Mailgun, SendGrid...) | Tous les e-mails sortants (factures, relances, confirmations) | Selon le fournisseur choisi | Variables SMTP_* |
| Discord (2 webhooks) | Validation humaine des actions pub + des candidatures Gatekeeper | Gratuit, un serveur Discord | Variables DISCORD_*_WEBHOOK |
| Stripe | Paiement carte international | dashboard.stripe.com | Admin → Paramètres de paiement |
| PayPal | Paiement alternatif international | developer.paypal.com | Admin → Paramètres de paiement |
| MonCash (Digicel) | Paiement mobile Haïti | Portail marchand Digicel MonCash | Admin → Paramètres de paiement |
| Natcash | Paiement mobile Haïti (alternatif) | Portail marchand Natcash | Admin → Paramètres de paiement |
| Google (OAuth Business Profile) | Lecture/réponse aux avis clients | console.cloud.google.com, activer l'API Business Profile | Admin → Google Business Profile |
| Meta (WhatsApp Business Cloud API) | Canal WhatsApp — numéro + vérification business | business.facebook.com | Admin → WhatsApp Business |
| Meta (Graph API Ads/Page) | Lecture/action sur les comptes pub clients, publication Facebook | App Meta Business + App Review (`ads_management`, `pages_manage_posts`) | Par client, via le portail ou l'admin |

**Note finance/risque** : ne jamais activer un service en mode production avant d'avoir testé en mode sandbox (Stripe test mode, MonCash sandbox, etc.).
