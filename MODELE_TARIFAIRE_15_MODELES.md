# Modèle tarifaire — 3 onglets, 4 pôles, 15 modèles (version corrigée)

Version corrigée du prompt directeur fourni, avec 9 incohérences réparées. Chaque correction est annotée pour que tu voies exactement ce qui a changé et pourquoi. Rien d'autre n'a été modifié — les prix, les secteurs cibles et la structure générale restent tels que tu les as définis.

## Addendum — décisions prises lors de la révision du prompt "Marketing & Recrutement"
Un second prompt, spécialisé sur M1-M7, a révélé 4 points à trancher. Décisions actées :
1. **Marge nette cible : reste 50-75%** (pas 50-65% proposé dans le second prompt — cette fourchette entrait en contradiction avec la règle du prix plancher déjà en place).
2. **M2 garde sa distinction Haïti/International** (300$ Haïti / 500$ International), pas un prix unique de 500$ partout.
3. **M3 (immobilier)** : la commission % sur vente reste exclue pour l'immobilier, explicitement en attente de validation juridique — pas une décision business définitive. Voir `config/pricingModels.js`, commentaire du modèle M3.
4. **M6** : un profil n'est facturable comme "qualifié" que si les DEUX conditions sont réunies — score > 80/100 ET toutes les questions éliminatoires validées. Appliqué comme garde serveur dans `routes/admin.js` (`PATCH /candidates/:id`), pas seulement une règle UX.
5. **Taux de change mis à jour** (révision trimestrielle) : 1 USD = 132,01 HTG, 1 EUR = 143,27 HTG (≈0,9214 EUR/USD) — reflété dans `lib/currency.js`.

## Addendum — décisions prises lors de la révision du prompt "Développement Code & No-Code"
Tous les montants de base (M12-M15) correspondaient déjà exactement à ce qui était codé. Une vraie nouveauté : ce prompt introduit une **marge différenciée par type de projet**, jamais vue avant. Décision actée : on l'adopte.

- **No-Code (M12, M13)** : cible 60-75% de marge. Coûts directs plafonnés à 30% du CA (réserve 10% fixe) → marge plancher 60%, jusqu'à 75% si les coûts réels sont plus bas. Le repère "prix = 3x coûts" (≈67% de marge) reste valable tel quel pour ces deux modèles — il tombe confortablement dans la fourchette.
- **Code sur-mesure (M14, M15)** : cible 50-60% de marge. Coûts directs plafonnés à 40% du CA (réserve 10% fixe) → marge plancher 50%, jusqu'à 60% si les coûts réels sont plus bas. **Le repère "3x coûts" ne s'applique PAS ici** (il donnerait 67%, au-dessus du plafond de 60% visé) — le bon repère pour ces deux modèles est **prix = 2x à 2,5x coûts directs** (50% à 60% de marge).

Aucun prix public affiché au client ne change — cette distinction est uniquement une règle de pricing interne (back-office), pas une donnée codée dans `config/pricingModels.js` ni affichée sur le site.

---

## 1. Structure globale (inchangée)
- **Onglet 1 — Marketing & Recrutement** : 7 modèles (M1-M4 Marketing Digital, M5-M7 Recrutement RH).
- **Onglet 2 — Automatisations IA & CRM** : 4 modèles (M8-M11).
- **Onglet 3 — Développement Code & No-Code** : 4 modèles (M12-M15).
- Accès transversal **ONG & Institutions Internationales**.

---

## 2. Règles financières globales — CORRIGÉES

### Devises & taux de référence [CORRIGÉ]
> **Problème original** : taux codés en dur (`1 USD = 130,84 HTG`). Un taux figé dans le prompt/le code devient faux en quelques semaines — la gourde est historiquement volatile. Le projet a déjà la bonne pratique ailleurs (`HTG_PER_USD` en variable configurable).

**Règle corrigée** : les taux USD/HTG/EUR sont stockés en configuration serveur (jamais codés en dur dans une page ou un prompt), avec une révision **trimestrielle obligatoire pour LES DEUX devises** (pas seulement HTG). Avant toute mise en ligne, vérifier le taux réel du jour auprès d'une source fiable (banque centrale, XE.com) plutôt que de réutiliser un chiffre ancien.

### Rentabilité & règle des 3 enveloppes [CORRIGÉ]
> **Problème original** : la règle fixait Bénéfice à exactement 50% du CA, alors que la marge cible annoncée est "50% à 75%" — les deux ne pouvaient pas être vrais en même temps.

**Règle corrigée** (les enveloppes s'appliquent comme un plafond/plancher, pas des pourcentages fixes) :
- **Opérations** : coûts directs réels, **plafonnés à 40% du CA** — si un projet dépasse ce plafond, le prix du modèle doit être revu, pas le plafond.
- **Réserve** : 10% fixe du CA.
- **Bénéfice** : le reste — ce qui donne naturellement 50% (quand les coûts sont au plafond de 40%) jusqu'à 75%+ (quand les coûts réels sont bien inférieurs). La fourchette "50-75%" n'est donc plus en contradiction avec la règle des enveloppes, elle en découle.
- Prix plancher = 3x coûts directs (donne mathématiquement ~66,7% de marge au plancher — cohérent avec la fourchette).

### Le reste des règles (paiement initial obligatoire, séparation des frais externes, max 2 révisions) reste inchangé — pas d'incohérence trouvée là.

---

## 3. Les 15 modèles — avec corrections

### ONGLET 1 — Marketing Digital (M1-M4) & Recrutement (M5-M7)

**M1 — Abonnement mensuel fixe (Retainer)** *(inchangé)*
PME, cliniques, écoles, restaurants. Engagement 3 mois, 100% d'avance + Onboarding 100-250$. Paliers : Starter (300$ HTG / 500$ Int.), Croissance (650$ HTG / 1100$ Int.), Performance (1200$ HTG / 2200$ Int.), Sur-mesure (3500-8000$+).
*Point de vigilance (pas une erreur de cohérence, mais business) : 100% d'avance sur 3 mois est un engagement initial élevé pour le segment PME/école visé — à tester en conditions réelles avant de le généraliser.*

**M2 — Frais fixes + % Budget Pub** [CORRIGÉ : variante HTG ajoutée]
> **Problème original** : seul un chiffre USD était donné, sans équivalent HTG, alors que presque tous les autres modèles ont les deux.

E-commerce, vente au détail. **300$ HTG / 500$ Int.** fixe d'avance (ratio aligné sur M1) + 15% à 20% du budget pub géré (inchangé, proportionnel donc pas besoin de variante devise).

**M3 — Paiement à la performance** [CORRIGÉ : retrait de la commission % pour l'immobilier]
> **Problème original** : une commission en % sur le prix de vente d'un bien immobilier chevauche le métier réglementé d'agent immobilier dans la plupart des juridictions — pas celui d'une agence marketing. Mélanger "$/lead" et "% de vente" dans un même modèle mélange aussi deux économies incomparables (quelques dollars vs potentiellement des milliers).

- **Immobilier** : Setup 300-800$ d'avance + **10-15$/lead qualifié uniquement**. (La commission en % sur la vente est retirée — à ne jamais proposer sans validation juridique locale au préalable.)
- **Concessionnaires auto, services haut de gamme** : Setup 300-800$ d'avance + 10-15$/lead qualifié OU 2-10% commission vente, **avec un plafond en dollars à définir par deal** (pour éviter une commission disproportionnée sur une vente exceptionnelle).

**M4 — Campagne ponctuelle (One-shot) & ONG** [CORRIGÉ : séparé en structure de base + variante institutionnelle]
> **Problème original** : deux structures de paiement incompatibles (50/50 simple vs tranches 30-40/30/30-40 + majoration fiscale) étaient présentées comme "un seul modèle", ce qui cassait la promesse de 15 modèles distincts.

Un seul modèle, deux variantes de paiement clairement séparées (toujours M4, le compte de 15 reste exact) :
- **Structure de base** (événementiel, lancements) : ex. 1200$, paiement 50/50.
- **Variante institutionnelle** (ONG/organismes internationaux) : remplace le 50/50 par des tranches 30-40% / 30% / 30-40%, NIF/patente/quitus requis, majoration +10% impôts. 1000-3000$ (locale) / 3000-12000$+ (internationale).

**M5 — Campagne de recrutement au forfait** [CORRIGÉ : acompte précisé]
> **Problème original** : "50-100% d'avance" est une fourchette de 50 points dans un document qui se veut "non négociable" — ce n'est pas une règle, c'est une absence de règle.

Hôtellerie, restauration, commerces. 500$ HTG / 1200$ Int. (campagne 3 semaines). **Acompte fixé à 50% à la signature + 50% à la diffusion de la campagne** (aligné sur la structure de base de M4, cohérent avec le reste du document).

**M6 — Coût par candidat qualifié (Lead RH)** [CORRIGÉ : honnêteté technique ajoutée]
> **Problème original** : le modèle suppose un scoring automatique ("> 80/100") qui n'existe dans aucune ligne de code du projet aujourd'hui.

Transport (CDL), BTP, profils rares. Setup 350$ d'avance + 15-50$ (ex. 30$) par profil vérifié, via questions éliminatoires et **scoring > 80/100 sur une grille de critères — évalué manuellement par un recruteur aujourd'hui ; une automatisation IA du scoring est un développement séparé, à chiffrer et construire seulement si ce modèle trouve plusieurs clients réels.**

**M7 — Recrutement complet à la commission** *(inchangé, aucune incohérence trouvée)*
ONG internationales, santé, finance (cadres). 10-20% (ex. 15%) du salaire annuel brut, acompte 30% signature / 70% embauche, garantie 30-60 jours.
*Point à clarifier (pas une erreur, une zone grise) : que se passe-t-il concrètement si le candidat part avant la fin de la garantie — remboursement partiel ou remplacement gratuit ? À trancher avant de signer le premier contrat.*

### ONGLET 2 — Automatisations IA & CRM (M8-M11) *(aucune incohérence de calcul trouvée)*

**M8 — Setup Unique + Maintenance.** PME, cliniques, cabinets, écoles, immobilier. Setup 750$ HTG / 2000$ Int. (50/50) + Maintenance 150$ HTG / 400$ Int./mois.

**M9 — Licence Clé en Main (SaaS-in-a-Box).** Commerces, salons, restaurants. Démarrage 250$ + 200$/mois HTG ou 497$/mois Int. (100% Setup + Mois 1 d'avance).

**M10 — Hybride IA + Commission relances.** [Point de vigilance, pas une correction chiffrée : l'attribution — prouver qu'une vente vient bien de la relance IA et pas d'un achat qui serait arrivé de toute façon — est un vrai point de friction contractuelle à définir précisément (ex. : fenêtre de 48h après relance = attribuée à l'IA) avant de facturer la première commission.] E-commerce, auto, cliniques esthétiques. Setup 500$ d'avance + 10-15% du CA généré par les relances IA.

**M11 — Projet Sur-Mesure IA/CRM.** ONG, finance, hôpitaux, grandes entreprises. 5000$ à 15000$+ (tranches 40/30/30, +10% majoration ONG).

### ONGLET 3 — Développement Code & No-Code (M12-M15) *(aucune incohérence trouvée — déjà cohérent avec les acomptes 40/30/30 déjà utilisés ailleurs dans la plateforme)*

**M12 — Forfait Clé en Main (No-Code Rapide).** 600$ HTG / 1500$ Int. (50/50) + Maintenance optionnelle 75$ HTG / 150$ Int./mois.

**M13 — E-Commerce / Portail + Maintenance.** 1500$ HTG / 3500$ Int. (40/30/30) + Maintenance 150$ HTG / 350$ Int./mois.

**M14 — MVP / Application SaaS.** 4000$ à 8000$ (sprints 40/30/30).

**M15 — Architecture Sur-Mesure (Code Pur).** 10000$ à 25000$+ (40/30/30, +10% majoration ONG) + SLA 800-2000$/mois.

---

## 4. Point d'architecture à trancher avant de coder (pas une correction de prix, une décision de conception)

Le "Diagnostic Central" décrit dans le prompt original fait doublon avec le **Neuro-Closer déjà construit et déjà réel** sur le site actuel. Avant de coder quoi que ce soit :
- **Option A — Remplacer** : le Diagnostic Central devient le seul agent de qualification, le Neuro-Closer est retiré.
- **Option B — Réutiliser** : le sélecteur en 3 clics de la page d'accueil est juste la façade visuelle, qui alimente le Neuro-Closer existant en arrière-plan (pas un deuxième cerveau séparé).

**Recommandation** : Option B — on a déjà un agent testé en réel, le reconstruire de zéro serait perdre ce qui marche déjà.

## 5. Dépendance technique à ne pas sous-estimer

Les modèles M5-M7 (pôle Recrutement) demandent une vraie infrastructure de gestion de candidats (profils, scoring, suivi) qui n'existe dans aucune table de la base actuelle — c'est un développement à part, pas une ligne de prix sur une page. À chiffrer séparément si tu veux lancer ce pôle, suivant la même discipline que les autres cahiers des charges déjà écrits dans ce projet.
