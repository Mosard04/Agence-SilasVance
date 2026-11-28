-- Acomptes de 40-50% à la signature (cahier des charges, section 5 "Règles de
-- gestion" : "Exiger systématiquement un acompte de 40% à 50% à la signature de
-- chaque contrat"). Avant cette migration, il n'existait AUCUNE route pour créer
-- une facture depuis l'admin (uniquement les données de démo importées par
-- migrate-to-postgres.js) — voir routes/admin.js, POST /invoices (nouveau).
--
-- Une "facture de contrat" devient maintenant TOUJOURS une PAIRE de deux lignes
-- liées (kind='deposit' + kind='balance'), jamais une seule ligne — l'acompte
-- n'est pas une option cochée, c'est la seule façon de créer un nouveau contrat
-- depuis ce point. kind='full' reste le défaut pour ne pas casser les factures
-- déjà existantes (démo + futures factures ponctuelles hors-contrat, ex: frais
-- additionnels facturés à part).
ALTER TABLE invoices ADD COLUMN kind TEXT NOT NULL DEFAULT 'full' CHECK (kind IN ('deposit', 'balance', 'full'));
ALTER TABLE invoices ADD COLUMN linked_invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL;
-- Contrainte au niveau base, pas seulement applicative : empêche un bug futur
-- d'enregistrer un acompte de 20% ou 90%, même en contournant la route admin.
ALTER TABLE invoices ADD COLUMN deposit_pct SMALLINT CHECK (deposit_pct IS NULL OR deposit_pct BETWEEN 40 AND 50);
ALTER TABLE invoices ADD COLUMN contract_total_usd NUMERIC(10,2);
ALTER TABLE invoices ADD COLUMN paid_at TIMESTAMPTZ;
