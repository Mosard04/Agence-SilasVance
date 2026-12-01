# TODO_ECOSYSTEM — Feuille de route active

Les anciennes fonctionnalités en attente (scoring prédictif, agent SDR, générateurs génériques, les 11 automatisations verticales, email marketing en masse, extension Meta Ads, génération de blog par IA, retargeting catalogue, tunnel webinaire, parrainage, et les cahiers des charges "agent IA déployé chez le client") sont retirées de ce fichier — elles restent documentées dans leurs propres fichiers (`CAHIER_DES_CHARGES_*.md`) et dans l'historique Git si elles redeviennent pertinentes un jour. Ce document ne contient maintenant que ce sur quoi on avance réellement.

---

## 0. Priorité absolue — ✅ TERMINÉ

**Fermer l'écart WhatsApp-IA.** Le site promet "notre IA répond à vos messages WhatsApp" — c'est maintenant vrai en code (voir 2.1). Reste uniquement une vraie clé Anthropic + un vrai numéro Meta WhatsApp Business pour passer en production (section 3).

---

## 1. Déjà terminé et fonctionnel (base solide)
Sécurité (Zero-Trust, vault AES-256-GCM, anti-CSRF, audit immuable), CRM/Espace Client complet, Neuro-Closer (agent IA réel sur le site), Gatekeeper IA, RAG documentaire, 4 passerelles de paiement réelles testées, portefeuille interne, facturation à l'usage, multi-tenant marque blanche, A/B testing, blog/SEO, lead magnets, dons, devis configurateur, coffre documentaire, scaling (Redis/cluster/CDN).

---

## 2. À coder maintenant — ✅ TOUT TERMINÉ

Les 3 points ci-dessous sont faits et testés en réel. Il ne reste plus aucun code à écrire pour ce MVP — seulement la section 3 (clés API/comptes externes) pour que tout passe en production.

### 2.1 Fermer l'écart WhatsApp-IA ✅ TERMINÉ
- [x] Webhook WhatsApp entrant branché sur la même logique que le Neuro-Closer (voir `lib/whatsappAgent.js`, migration `043_whatsapp_agent.sql`) : réponse Claude réelle, RAG, `capture_lead`, réutilise `SYSTEM_PROMPT`/outils exportés depuis `routes/neuroCloser.js`.
- [x] Un seul numéro pour l'instant (celui de Zile Group) — pas de multi-tenant, conforme à la décision prise.
- [x] `budgetGuard` branché (portée `agency`, agent `whatsapp_agent`).
- [x] Consigne bilingue créole/français explicite ajoutée au prompt (`WHATSAPP_SUFFIX`).
- [x] Réponse envoyée AVANT que Meta ne retente le webhook (res.json immédiat, traitement IA ensuite, sans bloquer).
- [x] Test réel effectué : webhook signé → message stocké → agent déclenché → appel Claude réel atteint (401 avec clé de test, erreur propre) → tentative d'envoi WhatsApp réelle (erreur propre, credentials de test) → session créée correctement en base, aucun crash. Données et fausses clés de test nettoyées après coup.
- NOTE : la vraie validation de bout en bout (réponse réellement reçue sur un téléphone) n'est possible qu'avec une vraie clé Anthropic + un vrai numéro Meta Business — voir section 3.

### 2.2 Rendre la preuve publique visible dès qu'elle existe ✅ TERMINÉ
- [x] Nouvelles catégories réelles ajoutées à `GET /api/stats/counters` : `realDiagnostics` (sessions qualifiées Neuro-Closer + agent WhatsApp, comptées en direct) et `caseStudiesPublished` (`case_studies` publiées) — jamais saisies à la main, toujours recalculées depuis la base.
- [x] `site/assets/counter-band.js` n'affiche que les compteurs réellement non-nuls (évite d'afficher un "0" qui se lirait comme "aucune activité") ; message honnête conservé si tout est à zéro.
- [x] Formulaire admin de création/édition/publication d'étude de cas déjà existant et fonctionnel (`admin/assets/admin.js`, vue "Études de cas") — vérifié, rien à ajouter.
- [x] Test réel : compteur à 0 → message honnête affiché ; 2 sessions qualifiées insérées → seul "2 diagnostics qualifiés" s'affiche, le reste reste masqué ; donnée nettoyée après test, cache applicatif vidé et revérifié à 0.

### 2.3 Baromètre Digital Haïti ✅ TERMINÉ
- [x] Formulaire de capture ("être notifié à la sortie du premier classement") ajouté directement dans la carte d'explication de `site/barometre.html` — réutilise `POST /api/leads` déjà existant (branch `marketing`, message fixe), zéro nouvelle route, zéro nouvelle table.
- [x] Piège à robots (`website`) et validations déjà en place côté `routes/leads.js` réutilisés tels quels.
- [x] Test réel : formulaire rempli et soumis dans le navigateur → message de succès affiché → ligne vérifiée dans `leads` (bon nom, email, branch, message) → donnée de test supprimée après coup.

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
