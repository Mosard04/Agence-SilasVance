# Agents IA — System Prompts prêts à l'emploi

Chaque fichier `.txt` de ce dossier est un System Prompt complet, prêt à copier-coller directement dans :
- Le champ "System Prompt" d'un module OpenAI/Claude dans Make.com
- Le paramètre `system` d'un appel API (OpenAI, Anthropic)
- N'importe quel outil no-code qui accepte un prompt système

## Liste des agents

| Fichier | Agent | Pôle | Statut (voir checklist) |
|---|---|---|---|
| `01-copywriter.txt` | Concepteur-Rédacteur IA | Marketing | À souscrire (API texte) |
| `02-directeur-artistique.txt` | Directeur Artistique IA | Marketing | À souscrire (API image) |
| `03-monteur-video.txt` | Assistant Monteur Vidéo IA | Marketing | À souscrire (outil vidéo IA) |
| `04-secretaire-whatsapp.txt` | Secrétaire Commercial WhatsApp IA | Automatisation | **Prêt** — le plus mature |
| `05-data-entry.txt` | Agent de saisie IA | Automatisation | **Prêt** |
| `06-developpeur-nocode.txt` | Développeur No-Code IA | Développement | **Prêt** |
| `07-developpeur-code.txt` | Développeur Code IA | Développement | À souscrire (assistant de code) |
| `08-sdr.txt` | Prospecteur SDR IA | QG | À souscrire (enrichissement) |
| `09-agent-financier.txt` | Agent Financier IA | QG | Partiel (PDF prêt, email à configurer) |
| `10-chasseur-clients.txt` | Chasseur de Clients IA | QG | À souscrire (veille) |
| `11-veille-tendances.txt` | Veille Tendances Virales IA | QG | À souscrire (veille sociale) |
| `12-tri-information.txt` | Tri de l'Information IA | QG | **Prêt (v1)** |

## Comment les utiliser concrètement

1. Ouvre le fichier `.txt` de l'agent que tu veux activer
2. Copie tout le contenu
3. Colle-le dans le champ "System Prompt" / "Instructions système" de ton outil (Make.com, API OpenAI/Claude, etc.)
4. Vérifie que la clé API correspondante est bien dans `server/.env` (voir `.env.example` — chaque variable est commentée avec l'agent qu'elle active)

## Documents complémentaires

- **`zile-group-system-prompts-agents-ia.docx`** (dans les fichiers livrés) — la même chose en version imprimable, avec la checklist complète des comptes/API à créer
- **`zile-group-charte-agents-ia.docx`** — le cahier des charges détaillé de chaque agent (personnalité, objectifs, interdictions) qui a servi de base à ces prompts
- **`server/.env.example`** — où placer chaque clé API une fois obtenue

## Rappel de sécurité

Ne colle jamais une vraie clé API dans ces fichiers `.txt` ou dans le System Prompt lui-même — les clés vont exclusivement dans `server/.env`, jamais dans un prompt, jamais dans du code visible.
