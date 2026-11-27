-- Dédoublonnage automatique des leads : un même email qui revient (formulaire de
-- contact OU Neuro-Closer, à n'importe quel moment — pas seulement dans la fenêtre
-- de 24h du garde-fou anti-spam existant dans routes/leads.js) est rattaché au
-- PREMIER lead avec cet email plutôt que de créer une fiche indépendante.
-- NULL = ce lead est "canonique" (le premier avec cet email, ou le seul) ; non-NULL
-- = ce lead est un doublon du lead référencé, dont l'historique (chaque message,
-- chaque date) reste conservé — rien n'est supprimé, juste rattaché.
ALTER TABLE leads ADD COLUMN duplicate_of_id INTEGER REFERENCES leads(id) ON DELETE SET NULL;
CREATE INDEX idx_leads_duplicate_of_id ON leads(duplicate_of_id);
