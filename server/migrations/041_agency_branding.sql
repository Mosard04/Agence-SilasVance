-- Marque blanche pour les agences locataires (voir migrations/020_mastra_multitenant.sql
-- pour le cloisonnement RAG déjà existant) : une agence revendeuse peut afficher
-- son propre nom/logo/couleur dans l'Espace Client de SES clients, sans toucher
-- au reste de l'isolation deja en place. NULL partout = look Zile Group par defaut
-- (l'agence bootstrap "Zile Group" n'a jamais besoin d'etre personnalisee).
ALTER TABLE agencies ADD COLUMN display_name TEXT;
ALTER TABLE agencies ADD COLUMN logo_url TEXT;
ALTER TABLE agencies ADD COLUMN primary_color TEXT;
ALTER TABLE agencies ADD COLUMN support_email TEXT;
