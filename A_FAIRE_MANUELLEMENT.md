# Creator Hub — ce que toi seul peux renseigner

Pour retrouver chaque endroit dans le code :

```bash
grep -rn "TODO-MANUEL" server site
```

## 1. Variables à ajouter dans `server/.env`

```env
# Sécurité (obligatoire en ligne) : openssl rand -hex 32
JWT_SECRET=
NODE_ENV=production

# Liens de paiement par palier (Stripe Payment Links, PayPal, MonCash…).
# Laisse vide : le bouton devient « Demander ce palier » (activation manuelle).
PAY_LINK_STARTER=
PAY_LINK_CREA=
PAY_LINK_PRO=

# Scripts générés par vraie IA (facultatif au début)
ANTHROPIC_API_KEY=

SUPPORT_EMAIL=contact@zilegroup.com
```

## 2. Prix

Paliers : Découverte 0 $, Starter 5 $, Créateur 14,95 $, Pro 19,97 $.
Pour les changer : `server/config/hubConfig.js` uniquement.

## 3. Points à renseigner, par ordre d'importance

| # | Quoi | Où | Pourquoi c'est manuel |
|---|------|----|----------------------|
| 1 | `JWT_SECRET` réel, HTTPS | `.env`, hébergeur | Sécurité des sessions |
| 2 | Liens de paiement par palier | `.env` (`PAY_LINK_*`) | Il faut un compte chez le prestataire |
| 3 | Webhook de paiement (activation automatique) | `routes/hub.js`, `/plan/request` | Dépend du prestataire choisi |
| 4 | Prestataire d'escrow agréé | `routes/hubAdmin.js`, actions `fund` et `release` | Aujourd'hui l'état est enregistré, aucun argent ne bouge |
| 5 | Clé API Claude (scripts IA) | `.env` + `generateScript()` dans `routes/hub.js` | Clé et facturation à ton nom |
| 6 | Rapport de tendances réel | `POST /api/admin-hub/trends` | Le contenu actuel est illustratif |
| 7 | Fichiers d'assets (polices, projets, audio) avec licence commerciale vérifiée | collection `assets` (`fileUrl`, `licenseVerified`) | Je ne peux pas t'accorder de licence audio |
| 8 | Vérification du Neuro-Score (API Meta, TikTok) | à créer | Comptes développeurs approuvés par chaque plateforme |
| 9 | Envoi d'e-mails aux créateurs (seulement ceux avec `marketingConsent`) | à créer | Service d'envoi (Brevo, Mailchimp…) |
| 10 | Textes EN/ES de la section site | `site/assets/i18n.js` | Traductions |
| 11 | Mentions légales et politique de confidentialité | site | Tu collectes des e-mails de créateurs |

## 4. Mise en place sur le site vitrine

1. Colle la section de `site/hub-teaser.snippet.html` dans `site/index.html`.
2. Ajoute dans ton pied de page : `<a href="/hub.html">Espace Créateurs</a>`.
3. Redémarre : `npm start`.
