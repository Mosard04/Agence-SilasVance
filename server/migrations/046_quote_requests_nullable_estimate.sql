-- M7 (recrutement à la commission) n'a pas de montant fixe possible — la
-- commission dépend du salaire du poste, qu'on ne connaît qu'au moment du
-- recrutement réel. Forcer un chiffre ici serait l'inventer. Les colonnes
-- doivent pouvoir rester NULL dans ce cas précis, honnêtement.
ALTER TABLE quote_requests ALTER COLUMN estimated_min_usd DROP NOT NULL;
ALTER TABLE quote_requests ALTER COLUMN estimated_max_usd DROP NOT NULL;
