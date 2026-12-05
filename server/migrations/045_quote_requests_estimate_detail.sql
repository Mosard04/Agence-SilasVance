-- Ajout tardif, migration 044 déjà appliquée (jamais modifier une migration
-- déjà passée, voir discipline du projet) : les 15 modèles ont des structures
-- de prix trop hétérogènes (montant fixe, fourchette, % commission, setup +
-- maintenance...) pour se réduire sans perte à un simple min/max — on garde donc
-- le détail complet de l'estimation montrée au client, dans la devise choisie.
ALTER TABLE quote_requests ADD COLUMN estimate_detail JSONB NOT NULL DEFAULT '{}';
