# Activer les statistiques de visite (respectueuses de la vie privée)

Chaque page du site contient déjà un bloc commenté, juste avant `</head>` :

```html
<!-- Analytics respectueux de la vie privée (Plausible ou Umami) — voir /site/README-analytics.txt
<script defer data-domain="TON-DOMAINE.com" src="https://plausible.io/js/script.js"></script>
-->
```

## Pourquoi Plausible ou Umami, et pas Google Analytics

- **Aucun cookie** posé sur le visiteur → pas besoin de bandeau "j'accepte les cookies", ce qui améliore la conversion (moins de friction).
- **Aucune donnée personnelle** collectée → conforme par défaut, cohérent avec la politique de confidentialité déjà rédigée sur le site.
- **Léger** → n'affecte pas la vitesse de chargement du site.

## Étapes pour l'activer

1. **Choisis un outil et crée un compte :**
   - [plausible.io](https://plausible.io) — payant (~9$/mois), le plus simple à démarrer
   - [umami.is](https://umami.is) — offre gratuite disponible (Umami Cloud), ou auto-hébergeable si tu veux zéro coût récurrent

2. **Ajoute ton domaine réel** dans le tableau de bord de l'outil choisi (une fois que ton site a un vrai nom de domaine — voir le plan de mise en ligne).

3. **Récupère le script exact** fourni par l'outil (il ressemble à celui déjà présent dans le code, avec ton domaine à la place de `TON-DOMAINE.com`).

4. **Dans chaque fichier `.html`** du dossier `site/`, décommente le bloc et remplace `TON-DOMAINE.com` par ton vrai domaine. Ou plus simple : demande-moi de le faire pour toutes les pages d'un coup une fois que tu as ton domaine et ton script — 30 secondes de travail à ce moment-là.

## Ce qu'il faut regarder en premier une fois activé

Le point le plus utile à surveiller : le **taux d'abandon sur `/diagnostic.html`**, question par question. C'est ce qui te dira concrètement si l'Audit Boomerang convertit bien ou s'il perd des gens à une question précise (souvent la question sur le chiffre d'affaires — les gens hésitent à donner cette info).
