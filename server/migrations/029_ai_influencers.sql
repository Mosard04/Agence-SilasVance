-- Comptes d'influenceurs IA (cahier des charges, Pilier 4 "Exporter les services
-- à l'international" : "Diffusion internationale via IA : gestion à distance de
-- comptes d'influenceurs IA sur les réseaux sociaux (TikTok, Instagram, LinkedIn,
-- X, Facebook) pour toucher une audience mondiale et générer des revenus
-- complémentaires").
--
-- Une persona = un compte ciblant UNE plateforme (pas une liste) : le style de
-- contenu diffère trop d'une plateforme à l'autre (TikTok court + hashtags,
-- LinkedIn professionnel, X concis...) pour qu'un seul "voice" couvre plusieurs
-- comptes de façon crédible — plus simple et plus honnête qu'une liste vague.
CREATE TABLE ai_influencers (
  id               SERIAL PRIMARY KEY,
  name             TEXT NOT NULL,
  niche            TEXT NOT NULL, -- ex: "marketing digital en Haïti", "voyage Caraïbes"
  voice            TEXT NOT NULL DEFAULT '', -- ton/style/personnalité de la persona
  platform         TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram', 'tiktok', 'linkedin', 'x')),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  -- Publication réelle : seule 'facebook' est câblée à une vraie API dans ce
  -- projet pour l'instant (voir lib/metaPublishing.js) — Instagram exige une
  -- image (Graph API ne publie jamais de texte seul), indisponible sans
  -- IMAGE_API_KEY (jamais branchée, voir .env.example) ; TikTok/LinkedIn/X
  -- demanderaient chacun leur propre intégration OAuth, non construites ici.
  -- facebook_page_id reste NULL pour les autres plateformes : le brouillon est
  -- généré pareil, juste publié manuellement par l'admin.
  facebook_page_id TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Même philosophie Human-in-the-Loop que client_outreach_log/b2b_outreach_log :
-- un brouillon par défaut, jamais publié sans action explicite.
CREATE TABLE influencer_posts (
  id               SERIAL PRIMARY KEY,
  influencer_id    INTEGER NOT NULL REFERENCES ai_influencers(id) ON DELETE CASCADE,
  platform         TEXT NOT NULL,
  caption_draft    TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'published', 'dismissed', 'failed')),
  external_post_id TEXT,
  error            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at     TIMESTAMPTZ
);
CREATE INDEX idx_influencer_posts_influencer_created ON influencer_posts(influencer_id, created_at);
