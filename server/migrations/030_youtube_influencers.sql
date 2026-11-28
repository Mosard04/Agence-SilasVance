-- Ajoute YouTube comme 5e plateforme pour les comptes d'influenceurs IA (demande
-- explicite : déploiement sur Meta, TikTok, LinkedIn, YouTube et X). Publication
-- réelle NON câblée pour YouTube (voir lib/metaPublishing.js — seule Facebook
-- publie automatiquement) : l'API YouTube Data v3 n'accepte que des vidéos
-- (upload binaire réel), jamais du texte seul ou une image — ce projet n'a pas
-- de génération vidéo (VIDEO_AI_KEY jamais branchée, voir .env.example). Un
-- brouillon de description/titre reste généré et à publier manuellement, comme
-- Instagram/TikTok/LinkedIn/X.
ALTER TABLE ai_influencers DROP CONSTRAINT ai_influencers_platform_check;
ALTER TABLE ai_influencers ADD CONSTRAINT ai_influencers_platform_check
  CHECK (platform IN ('facebook', 'instagram', 'tiktok', 'linkedin', 'x', 'youtube'));
