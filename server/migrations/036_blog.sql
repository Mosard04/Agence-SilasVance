-- Blog/SEO — articles publiés sur le site vitrine. Contenu rédigé par l'admin
-- (même niveau de confiance que les études de cas, migrations/026_case_studies.sql) :
-- pas de validation anti-XSS sur body_html, car seul un admin déjà authentifié
-- peut écrire ce contenu, jamais un visiteur.
CREATE TABLE blog_posts (
  id                SERIAL PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  title             TEXT NOT NULL,
  excerpt           TEXT NOT NULL DEFAULT '',
  body_html         TEXT NOT NULL,
  cover_image_url   TEXT,
  meta_title        TEXT,
  meta_description  TEXT,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  author            TEXT NOT NULL DEFAULT 'Zile Group',
  published_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_blog_posts_status_published ON blog_posts(status, published_at DESC);

CREATE TRIGGER trg_blog_posts_updated_at BEFORE UPDATE ON blog_posts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
