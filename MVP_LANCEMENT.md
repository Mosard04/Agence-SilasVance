# Arrangement du projet pour le lancement MVP

Ce document consolide toutes les décisions déjà prises dans cette conversation (Phase 3 de l'audit + la liste de crédibilité) en une seule checklist de lancement. Rien ici n'est nouveau — c'est l'exécution de ce qui était déjà décidé.

## Déjà fait dans cette session
- Liens vers Hub Créateurs (`cercle.html`, `createurs.html`, `nos-createurs.html`) retirés des pieds de page de 14 pages du site public. Les pages existent encore (rien supprimé), juste plus accessibles depuis la navigation normale. L'inscription libre était déjà fermée côté serveur (`410`) avant même cette session.
- Code poussé sur GitHub (commit `54cb5b4`).

## À GARDER visible (ce qui fait la crédibilité)
- Les 3 pôles (Marketing/Automatisation/Dev) et leurs pages — cœur de l'offre.
- Le configurateur de devis, le blog, les lead magnets, les dons — tous réels et fonctionnels.
- Le Baromètre Digital Haïti — garder, mais il affiche honnêtement "pas encore de classement". Ne pas le présenter comme terminé à un prospect.
- L'Espace Client (PWA) — c'est ta meilleure preuve de sérieux technique, à montrer activement, pas à laisser silencieux.

## À PRODUIRE (contenu, pas du code)
- Au moins 1 étude de cas réelle dès le premier client signé (bibliothèque à 0 aujourd'hui) — priorité n°1, voir [PLAN_VERS_20_CLIENTS.md](PLAN_VERS_20_CLIENTS.md).
- 2-3 articles de blog réels (pas générés automatiquement) sur les secteurs déjà chauds (éducatif, e-commerce, immobilier).
- Présence active LinkedIn/Instagram liée à l'agence (voir le plan de viralité séparé).

## En PAUSE (construit mais pas prioritaire à activer maintenant)
- WhatsApp Business et Google Business Profile : code prêt, activation dépend de clés externes (numéro vérifié, compte Google du client) — à activer au cas par cas, pas en masse.
- Les paliers payants du Hub Créateurs (`PLANS` dans `hubConfig.js`) : le backend reste intact (risque de casser les paiements existants en le retirant maintenant), mais plus aucune porte d'entrée publique ne mène à ces paliers depuis le site.

## COUPÉ pour l'instant (tout le backlog #55-76)
Scoring prédictif, agent SDR, générateurs de devis/contrats génériques, assistant CRM conversationnel, les 11 automatisations verticales (e-commerce, immobilier, santé, finance, SaaS, RH, juridique, EdTech, logistique, ONG, B2B2B), email marketing en masse, extension Meta Ads, génération d'articles par IA, retargeting catalogue, tunnel webinaire, parrainage générique.
**Règle** : aucun de ces points ne se construit avant qu'un client réel, payant, le demande explicitement — voir la règle finale de [PLAN_VERS_20_CLIENTS.md](PLAN_VERS_20_CLIENTS.md).

## Les 2 cahiers des charges "Agent IA déployé chez le client"
Restent des projets séparés à chiffrer, jamais inclus par défaut — voir [CAHIER_DES_CHARGES_AGENT_IA_OPTION_B.md](CAHIER_DES_CHARGES_AGENT_IA_OPTION_B.md) et les 2 documents WhatsApp associés.
