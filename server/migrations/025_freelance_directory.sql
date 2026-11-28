-- Répertoire de freelances par spécialisation (cahier des charges, Pilier 3
-- "Agence-Réseau" : "Constitution d'un vivier de consultants externes —
-- collaboration à la demande avec des pigistes spécialisés (rédacteurs médicaux,
-- développeurs web, experts juridiques, traducteurs créole/français/anglais/
-- espagnol)" — pour répondre à des appels d'offres dans des secteurs très
-- techniques sans masse salariale fixe.
--
-- Table SÉPARÉE de "partners" plutôt qu'un 3e "type" ajouté à cette table déjà
-- surchargée (commission_rate, champs créateur/influenceur instagram/tiktok/
-- followers/points/tier...) : un freelance de ce répertoire n'est ni un apporteur
-- d'affaires commissionné, ni un créateur UGC — c'est un consultant externe payé
-- à la mission, pas dans le modèle de commission existant. Même logique que la
-- décision de ne PAS fusionner ce concept dans une table déjà conçue pour autre
-- chose (voir migrations/020_mastra_multitenant.sql, même raisonnement appliqué
-- à "agencies" vs "clients").
--
-- Spécialisation en texte libre (pas une liste fermée) : le cahier des charges ne
-- donne que des EXEMPLES (médical, web, juridique, traduction) — un vivier réel
-- couvrira des besoins imprévus (énergie, industrie lourde...), une liste figée
-- empêcherait d'en ajouter sans migration.
--
-- agency_id : même bootstrap "Zile Group" que b2b_prospects/mastra_rag_documents,
-- prêt pour la sous-location future de l'outil à d'autres agences locataires
-- (Pilier 4) sans retouche de schéma.
CREATE TABLE freelancers (
  id              SERIAL PRIMARY KEY,
  agency_id       INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  specialization  TEXT NOT NULL,
  languages       TEXT NOT NULL DEFAULT '', -- ex: "créole, français, anglais" — surtout pertinent pour les traducteurs
  rate_usd        NUMERIC(10,2),
  rate_unit       TEXT NOT NULL DEFAULT 'projet' CHECK (rate_unit IN ('heure', 'jour', 'projet')),
  availability    TEXT NOT NULL DEFAULT 'disponible' CHECK (availability IN ('disponible', 'occupe', 'indisponible')),
  notes           TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, email)
);
CREATE INDEX idx_freelancers_agency_specialization ON freelancers(agency_id, specialization);
