# CDN

Un CDN (Cloudflare, Fastly, CloudFront...) est un réseau de serveurs tiers répartis
dans le monde, pas quelque chose qui vit dans ce repo — on ne "code" pas un CDN,
on branche le site dessus. Ce qu'on contrôle par contre, et qui est déjà fait côté
code (voir `server/server.js` et `server/middleware/security.js`), ce sont les
en-têtes `Cache-Control` qui disent à ce réseau quoi garder en cache et quoi ne
jamais garder :

- Tout ce qui est sous `/api` est **`no-store` par défaut** (facture, données du
  portail client, commissions partenaire...) — un CDN ne les mettra jamais en
  cache, même par erreur. Les quelques routes vraiment publiques (compteurs du
  site, vitrine créateurs, plans, compteurs d'audit/leads) ont une exception
  explicite avec un cache court (30–300s).
- Les pages HTML sont en `no-cache` (toujours revalidées).
- Le CSS/JS/images sont en cache public 1h (pas de nom de fichier versionné pour
  l'instant, donc pas plus long sans risquer de servir une vieille version après
  un déploiement).

## Mise en place (quand tu seras prêt — gratuit, ~10 minutes)

1. Crée un compte sur [cloudflare.com](https://cloudflare.com) et ajoute ton domaine.
2. Cloudflare te donne 2 "nameservers" à coller chez ton registrar de domaine
   (où tu as acheté zilegroup.com) à la place des nameservers actuels.
3. Dans Cloudflare, assure-toi que l'enregistrement DNS A de ton domaine pointe
   vers l'IP de ton VPS/serveur, avec le petit nuage **orange** activé (= proxied).
   C'est ce nuage orange qui fait de Cloudflare un vrai CDN devant ton site,
   plutôt qu'un simple DNS.
4. Ne rien changer côté code ni côté Cloudflare par défaut — Cloudflare respecte
   déjà les en-têtes `Cache-Control` ci-dessus tels quels.

## À éviter

Ne pas activer une "Page Rule" Cloudflare du type "Cache Everything" sur `/api/*`
— ça forcerait la mise en cache même des réponses marquées `no-store`, ce qui est
exactement ce qu'on veut éviter (données d'un visiteur servies à un autre).

## Après un déploiement

Les fichiers statiques n'ont pas de nom versionné (`style.css`, pas
`style.a1b2c3.css`), donc un visiteur peut recevoir une version mise en cache
jusqu'à 1h après un déploiement. Pour forcer la mise à jour immédiate : dans le
tableau de bord Cloudflare → Caching → **Purge Everything** (un clic, gratuit,
illimité).
