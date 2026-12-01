-- Test A/B de texte/CTA sur une page existante du site (PAS un editeur visuel
-- complet : chaque variante est un petit objet JSON de remplacements de texte,
-- applique par-dessus la page statique existante via site/assets/abtest.js).
CREATE TABLE page_variants (
  id          SERIAL PRIMARY KEY,
  page_key    TEXT NOT NULL,
  variant_key TEXT NOT NULL,
  label       TEXT NOT NULL DEFAULT '',
  overrides   JSONB NOT NULL DEFAULT '{}',
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (page_key, variant_key)
);

-- Journal brut impression/conversion par variante - le taux de conversion est
-- calcule a la volee (conversions/impressions), pas stocke.
CREATE TABLE page_variant_events (
  id          SERIAL PRIMARY KEY,
  variant_id  INTEGER NOT NULL REFERENCES page_variants(id) ON DELETE CASCADE,
  event_type  TEXT NOT NULL CHECK (event_type IN ('impression', 'conversion')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_page_variant_events_variant ON page_variant_events(variant_id, event_type, created_at);
