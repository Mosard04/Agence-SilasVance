# Plan de viralité — toi (fondateur) et les personas IA, séparément

Les deux rôles sont différents et ne se remplacent pas : toi, tu incarnes la confiance humaine derrière Zile Group (surtout utile face à un prospect comme YSI ou Limanet, qui signe avec une personne, pas un logiciel). Les personas IA, eux, servent la portée et le volume, surtout à l'international, là où ta présence personnelle ne peut pas être partout à la fois.

---

## Partie 1 — Toi, fondateur

### Rôle
Devenir le visage reconnaissable de Zile Group sur les plateformes liées à l'agence (LinkedIn surtout, puis Instagram) — pas remplacé par l'IA, parce que la confiance institutionnelle (voir l'audit Limanet/YSI) vient d'une personne identifiable, pas d'un logo.

### Ce que ça veut dire concrètement
- Publier régulièrement en ton propre nom (pas seulement au nom de "Zile Group") : ce que tu apprends en construisant l'agence, les audits réels que tu fais, les leçons tirées — exactement la matière qu'on a produite ensemble dans cette conversation (le modèle Esdras/Banj, la méthode d'audit) est déjà du contenu publiable, reformulé.
- Utiliser ton compte privé pour une partie de cette présence (ex. : LinkedIn personnel) ET les comptes officiels de l'agence pour l'autre — les deux se renforcent, ne les sépare pas complètement.
- Rester toi-même, pas un personnage — c'est précisément ce qui te différencie des personas IA ci-dessous.

### Fonctionnalités de la plateforme que tu peux utiliser pour toi-même
- Le blog déjà construit — rien n'empêche d'y publier sous ton nom propre en plus des articles "agence".
- Les brouillons générés par le système d'influenceurs IA (partie 2) peuvent t'inspirer des angles, même si tu publies toi-même avec ta propre voix.

---

## Partie 2 — Personas IA, marché international

### Ce qui existe déjà (vérifié dans le code)
- 12 personas déjà déployées sur YouTube (tâche #34).
- Un système qui génère UN brouillon de publication par jour par persona active (`lib/influencerScheduler.js`) — jamais publié automatiquement, toujours une validation humaine avant.
- **Seul Facebook a une vraie publication automatique câblée** (`lib/metaPublishing.js`). Instagram, TikTok, LinkedIn, X : le brouillon est généré pareil, mais c'est toi (ou ton équipe) qui publie manuellement — pas encore d'automatisation complète sur ces plateformes.

### Ce que ça veut dire pour viser l'international
- Chaque persona a un `niche` et une `platform` définis en base — rien nn'empêche de créer de nouvelles personas ciblant un public international (anglophone, diaspora élargie) dès maintenant, dans l'admin existant.
- Ne pas promettre une publication automatique partout : pour toute plateforme autre que Facebook, le brouillon doit être relu et posté à la main. Prévoir qui fait ça si le volume augmente avec plusieurs personas internationales actives.
- Les personas IA sont déjà pensées, dans leur conception même (voir le commentaire du code, "Pilier 4 — Diffusion internationale via IA"), pour ce rôle précis — ce n'est pas un détournement, c'est leur usage prévu dès le départ.

### Limite à respecter
Ne jamais présenter une persona IA comme une vraie personne sans le signaler clairement si la réglementation ou la plateforme l'exige (Meta et plusieurs juridictions demandent une transparence sur le contenu généré par IA) — à vérifier avant un déploiement à grande échelle, surtout sur un marché international où les règles varient.

### Action immédiate possible, sans nouveau développement
Dans l'admin existant (section Influenceurs IA) : créer 1-2 nouvelles personas à niche internationale, laisser le système générer des brouillons, les relire et les publier à la main sur Instagram/LinkedIn en attendant une éventuelle automatisation plus large plus tard — exactement la même discipline "ne rien construire avant la demande" que le reste du plan.
