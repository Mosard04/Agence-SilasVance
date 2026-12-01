# TODO — Backlog restant (exécution autonome)

Chaque case n'est cochée qu'après : `node -c` propre sur tous les fichiers touchés, aucun octet NUL/binaire introduit, migration appliquée sans erreur, et un test réel (curl/psql/navigateur) qui prouve le comportement — jamais une case cochée "à l'instinct".

## 1. Intégration WhatsApp Business API ✅ TERMINÉ
- [x] Vérifier la vraie forme de l'API Meta WhatsApp Business Cloud (endpoints d'envoi, format du webhook entrant, auth) via la documentation officielle — jamais deviné
- [x] Migration : table whatsapp_messages (historique), colonnes de config si besoin
- [x] `server/lib/whatsapp.js` — envoi de message (texte), vérifié contre la doc réelle
- [x] Webhook entrant (`POST /api/webhooks/whatsapp`) + vérification de signature + challenge GET de validation Meta
- [x] Admin : réglages (token, phone_number_id, verify_token) via secretsStore, statut configuré/non configuré
- [x] Test réel : challenge GET (bon/mauvais token), signature POST (valide/invalide), message entrant persisté avec les bons champs, erreur réseau proprement capturée (DNS graph.facebook.com bloqué dans ce bac à sable — limite d'environnement, pas un bug de code)

## 2. Intégration Google Business Profile ✅ TERMINÉ
- [x] Vérifier la vraie forme de l'API Google Business Profile (OAuth2, endpoints avis/fiche) via doc officielle
- [x] Migration : table gbp_connections (tokens chiffrés par connexion via lib/vault.js), gbp_reviews (cache local des avis)
- [x] `server/lib/googleBusinessProfile.js` — OAuth2 + fetch/réponse avis, vérifié contre doc réelle
- [x] Routes admin : connecter un compte (OAuth redirect/callback avec state signé anti-CSRF), associer compte/fiche/client, synchroniser et répondre aux avis
- [x] Test réel : isConfigured, URL d'autorisation bien formée (scope, access_type=offline), `exchangeCodeForTokens` et `syncReviews` ont réellement atteint les serveurs Google et reçu une vraie erreur spécifique ("The OAuth client was not found") — preuve que la requête est bien formée, chiffrement/déchiffrement du refresh_token vérifié en aller-retour réel
- NOTE : pas de sélecteur automatique de compte/fiche Google (ça demanderait une API séparée, Account Management/Business Information API, hors de la recherche faite pour cette itération) — l'admin colle le nom de compte/fiche trouvé dans Business Profile Manager

## 3. Pages de collecte de fonds/dons ✅ TERMINÉ
- [x] Migration : table donation_pages + donations (réutilise les 4 passerelles de paiement déjà réelles)
- [x] Routes publiques (créer un don, webhook/retour de confirmation par passerelle), reçu PDF par jeton personnel
- [x] Admin : créer une page de don, publier/dépublier, voir les dons reçus
- [x] Page publique `site/don.html?slug=...` + `site/assets/don.js` (script externe — un `<script>` inline aurait été bloqué par la CSP `script-src 'self'`, bug attrapé et corrigé pendant le test)
- [x] Test réel : don via les 4 passerelles avec fausses clés (rejet propre côté curl ET navigateur réel avec CSRF), état jamais corrompu, validation email/montant testée, reçu PDF réellement généré et téléchargé (1 page, valide)

## 4. Facturation à l'usage (quotas fins) ✅ TERMINÉ
- NOTE DE CADRAGE : ai_budgets/ai_spend_log n'ont AUCUNE donnée par client aujourd'hui (seule la portée 'agency' est branchée, voir commentaire de migrations/015_ai_budget.sql — pas encore d'agent IA par client dans ce projet) ; une vue admin agence existe déjà (GET/POST /ai-budget). Afficher un quota client sur ces tables serait donc afficher du vide. Le seul quota RÉEL déjà appliqué par client est le stockage du coffre documentaire (CLIENT_QUOTA dans routes/documents.js) — c'est celui-ci qu'on rend visible.
- [x] Route client : GET /api/documents/quota (octets utilisés/quota/pourcentage, déjà calculé en interne, juste exposé)
- [x] Barre de progression dans l'Espace Client (vue Documents déjà construite) + alerte visuelle proche/au-dessus du quota
- [x] Admin : résumé d'utilisation du stockage par client dans la vue Coffre documentaire déjà construite (requête SQL vérifiée directement)
- [x] Test réel : upload réel → quota mis à jour correctement (95 octets exacts), seuil 90% déclenché avec la bonne couleur/texte en navigateur réel après simulation d'un quota presque plein

## 5. Multi-tenant en marque blanche ✅ TERMINÉ
- [x] Étendre la table agencies (déjà existante) avec branding (logo_url, couleur primaire, nom affiché, e-mail support)
- [x] Admin : modifier le branding d'une agence locataire (panneau repliable par agence, validation couleur hex)
- [x] Le portail client lit ce branding (NULL = look Zile Group par défaut, aucune agence n'est obligée d'en avoir)
- [x] Espace Client : logo/nom + couleur `--gold` réellement remplacés en CSS si branding présent
- [x] Test réel : branding appliqué en base → vérifié dans la réponse `/api/portal/data` → vérifié visuellement dans le navigateur (logo texte + variable CSS changés), couleur invalide rejetée, route admin protégée (403 sans session)

## 6. Page builder + A/B testing (recadré en MVP réaliste) ✅ TERMINÉ
- [x] PAS un éditeur visuel complet — variantes de texte/CTA appliquées via `data-ab="cle"` + `site/assets/abtest.js`
- [x] Migration : page_variants (page_key, variant_key, overrides JSON, actif) + page_variant_events (impression/conversion)
- [x] Route publique : assignation stable par cookie 90 jours + enregistrement impression ; route de conversion
- [x] Admin : créer/activer/désactiver/supprimer des variantes, voir impressions/conversions/taux par variante
- [x] Page d'exemple câblée : `site/devis.html` (clés hero.h1/hero.p/hero.cta), conversion déclenchée sur devis envoyé avec succès
- [x] Bug de CSP (script inline `window.AB_PAGE_KEY=...`) trouvé et corrigé avant tout test — clé de page déduite de l'URL à la place
- [x] Test réel : assignation stable confirmée (même variante sur 2 appels avec le même cookie), CTA réellement remplacé dans le navigateur, impression + conversion réelles comptées correctement (1 conversion / 3 impressions), aucune régression sur l'envoi de devis lui-même

## 7. Scoring prédictif continu des leads
- [ ] Formule pondérée (même logique que le Neuro-Score créateurs déjà construit) sur les données `leads` existantes
- [ ] Colonne/table de score + affichage admin trié par priorité réelle (pas juste urgence à 3 niveaux)
- [ ] Test réel : score recalculé sur des leads réels, tri correct

## 8. Agent SDR — enrichissement de contacts (API réelle, jamais de scraping)
- [ ] AUCUN contournement des protections anti-bot de sites tiers (LinkedIn etc.) — seulement une vraie API d'enrichissement payante (Hunter.io, Apollo, Clearbit...) une fois une clé fournie
- [ ] `server/lib/contactEnrichment.js` — vérifié contre la doc réelle du fournisseur choisi avant tout code
- [ ] Routes admin : lancer un enrichissement, voir le résultat
- [ ] Test réel : appel avec fausse clé (échec propre attendu)

## 9. Générateur de devis générique pour les clients de l'agence
- [ ] Distinct du configurateur Zile déjà construit — ici CHAQUE client de l'agence peut générer des devis pour SES propres clients
- [ ] Migration : client_quote_templates, client_quotes
- [ ] Admin + Espace Client : créer un gabarit, générer un devis PDF
- [ ] Test réel : génération PDF réelle, montants corrects

## 10. Générateur de contrats juridiques (NDA, prestation, bail)
- [ ] Bibliothèque de clauses + assemblage en PDF (même moteur que les factures, PDFKit)
- [ ] Admin : gérer les clauses ; Espace Client : générer un contrat à partir d'un gabarit
- [ ] Avertissement visible partout : un document assemblé automatiquement NE remplace PAS une relecture juridique réelle
- [ ] Test réel : génération PDF réelle avec clauses correctement injectées

## 11. Assistant analytique conversationnel (CRM en langage naturel)
- [ ] Claude + requêtes SQL en LECTURE SEULE uniquement (jamais d'écriture depuis cet agent), même architecture que le Neuro-Closer
- [ ] Garde-fou : liste blanche de tables/colonnes interrogeables, jamais de SQL généré exécuté sans validation de forme
- [ ] Test réel : question réelle → réponse correcte sur les vraies données

## 12. E-commerce : panier abandonné + SAV autonome
- [ ] Webhook générique recevant les événements panier (Shopify/WooCommerce — à brancher par client avec leurs vraies clés)
- [ ] Relance automatique (réutilise WhatsApp/e-mail déjà construits)
- [ ] SAV autonome : agent RAG sur la doc produit du client (réutilise l'infra RAG existante)
- [ ] Prévision de demande : NON inclus maintenant — a besoin d'un historique réel qui n'existe pour aucun client
- [ ] Test réel : webhook simulé → relance déclenchée correctement

## 13. Immobilier : qualification + matching automatique
- [ ] Migration : property_listings, buyer_profiles (budget/zone/financement)
- [ ] Requête de correspondance (chevauchement budget + zone)
- [ ] Admin + Espace Client : voir les correspondances
- [ ] Test réel : matching correct sur des données réelles

## 14. Santé : intake de pré-qualification + rappels anti no-show
- [ ] Formulaire d'intake structuré routant vers un niveau d'urgence — PAS un diagnostic médical, jamais présenté comme tel
- [ ] Rappels automatiques 48h/2h avant rendez-vous (réutilise appointment_slots + planificateur existant)
- [ ] Test réel : rappel programmé et envoyé au bon moment (simulé)

## 15. Finance : OCR de documents + règles anti-fraude (PAS un vrai KYC réglementaire)
- [ ] OCR via Claude vision sur un document identité/justificatif uploadé
- [ ] Avertissement explicite : ceci n'est PAS une conformité KYC légale — un vrai KYC réglementaire a besoin d'un prestataire agréé (Onfido, Jumio...)
- [ ] Détection de fraude en RÈGLES simples (seuils de montant, vélocité) sur les transactions réelles déjà en base — pas de ML sans historique
- [ ] Test réel : OCR sur un vrai document, règle de seuil déclenchée correctement

## 16. SaaS : détection d'upsell + support L1/L2 par RAG
- [ ] Détection d'upsell : seuils sur ai_budgets/ai_spend_log déjà en base
- [ ] Support L1/L2 : réutilise l'infra RAG déjà construite, pointée vers une doc support au lieu d'une doc de vente
- [ ] Test réel : franchissement de seuil détecté, réponse RAG correcte sur une vraie question support

## 17. B2B2B : scoring automatique de CV
- [ ] Extraction structurée d'un CV PDF (même infra que pdf-parse déjà utilisé pour le RAG) + score contre des critères
- [ ] Admin : définir les critères, voir le classement
- [ ] Test réel : scoring correct sur un vrai CV PDF
- [ ] (La réponse auto aux avis Google est traitée dans la section Google Business Profile ci-dessus — même connexion OAuth)

## 18. Juridique : extraction/classification de documents + relances d'échéances
- [ ] Classification Claude sur documents uploadés (même infra RAG)
- [ ] Relances d'échéances automatiques (réutilise le planificateur existant)
- [ ] Test réel : classification correcte, relance déclenchée au bon moment

## 19. EdTech : tuteur IA + tunnel d'admission
- [ ] Tuteur IA : agent conversationnel (même architecture que le Neuro-Closer)
- [ ] Tunnel d'admission : pipeline CRM structuré (réutilise le pattern deliverables/calendar_items)
- [ ] Détection de décrochage : NON inclus maintenant — a besoin de données d'usage réelles d'une plateforme étudiante qui n'existe pas encore
- [ ] Test réel : conversation réelle avec le tuteur, pipeline d'admission correct

## 20. Logistique : bons de commande + rapprochement de factures
- [ ] Extraction Claude sur bon de commande uploadé (même infra RAG/PDF)
- [ ] Rapprochement automatique contre les factures déjà en base
- [ ] Suivi d'expéditions : à brancher sur l'API d'UN transporteur réel à choisir avant de coder (DHL, FedEx, ou local haïtien) — pas de code générique sans savoir lequel
- [ ] Test réel : extraction correcte, rapprochement correct sur données réelles

## 21. ONG : gestion donateurs/subventions
- [ ] Migration : donors, grants (réutilise le pattern CRM clients/invoices déjà existant)
- [ ] Admin : suivi des dons/subventions reçus
- [ ] (La collecte de données terrain hors-ligne est un sous-projet à part — PWA offline-first — PAS inclus ici)
- [ ] Test réel : création/lecture réelle de donateurs et subventions

## 22. RH interne : onboarding/offboarding + helpdesk RH
- [ ] Checklists structurées (réutilise le pattern deliverables déjà existant)
- [ ] Helpdesk RH : ticketing simple (réutilise le pattern support déjà existant)
- [ ] Test réel : checklist créée et suivie correctement

## 23. Email marketing en masse (infrastructure — envoi réel nécessite un ESP)
- [ ] Séquences + templates + gestion de listes, au-dessus de lib/mailer.js déjà existant
- [ ] Lien de désabonnement + liste de suppression obligatoires avant tout envoi réel (conformité, pas optionnel)
- [ ] Admin : créer une séquence, voir les envois
- [ ] Test réel : séquence programmée et déclenchée correctement (SMTP réel nécessaire pour l'envoi final)

## 24. Extension Meta Ads : création de campagnes (pas seulement lecture)
- [ ] Étend metaAds.js déjà connecté en lecture — vérifier la vraie forme de l'API Marketing Meta avant tout code
- [ ] PAS TikTok Ads ni LinkedIn Ads ici — chacune a sa propre appli développeur à faire approuver par la plateforme, un délai hors de notre contrôle, à traiter comme un chantier séparé si besoin
- [ ] Test réel : création de campagne avec fausses clés (échec propre attendu)

## 25. Générateur d'articles de blog SEO (agent IA) + mots-clés
- [ ] Agent Claude + recherche web déjà disponible, écrit directement dans le CMS blog déjà construit (migrations/036_blog.sql)
- [ ] Admin : lancer une génération, relire/publier avant mise en ligne (jamais publié sans relecture humaine)
- [ ] Test réel : génération réelle d'un brouillon, insertion correcte en base

## 26. Retargeting catalogue dynamique (Meta Catalog API)
- [ ] Génération d'un flux produit (XML/CSV) à partir des données client
- [ ] Suppose que le client ait DÉJÀ un catalogue configuré dans Meta Commerce Manager — étape business de son côté, pas seulement de l'API
- [ ] Test réel : flux généré valide selon le format Meta

## 27. Tunnel webinaire/mini-cours comme aimant à prospects
- [ ] Page d'inscription + capture e-mail + rappels programmés (réutilise mailer + planificateur)
- [ ] L'hébergement vidéo live s'appuie sur Zoom/YouTube Live (API tierce) — PAS de serveur de streaming reconstruit ici
- [ ] Test réel : inscription réelle, rappel programmé correctement

## 28. Programme de parrainage/affiliation générique
- [ ] Généralise le système de commissions partenaires déjà existant (commissions.js, table partners) plutôt que repartir de zéro
- [ ] Liens de parrainage uniques + tracking + déclenchement de récompense
- [ ] Test réel : lien unique généré, tracking correct sur un parrainage simulé

---
**Statut global** : voir le message de progression le plus récent dans la conversation — ce fichier est la liste de référence, pas le journal d'exécution.
