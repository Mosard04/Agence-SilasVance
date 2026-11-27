-- Grand livre transparent : chaque facture peut décomposer son montant total en
-- "budget publicitaire" (reversé tel quel aux plateformes pub pour le compte du
-- client) et "honoraires agence" (la gestion/le service Zile Group) — visible
-- directement dans l'Espace Client (webapp/), pas seulement en interne.
-- NULL par défaut : une facture sans ventilation reste un simple montant global,
-- comme avant cette fonctionnalité — rien ne casse pour les factures existantes.
ALTER TABLE invoices ADD COLUMN ad_budget_usd NUMERIC(10,2);
ALTER TABLE invoices ADD COLUMN agency_fee_usd NUMERIC(10,2);
