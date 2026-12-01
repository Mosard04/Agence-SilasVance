-- Relie les deux TODO-MANUEL de paiement du Hub Créateurs aux passerelles
-- réelles déjà construites (Stripe/PayPal/MonCash/Natcash, voir
-- migrations/031_real_payments.sql et 032_wallet_natcash.sql) :
--
-- 1) Abonnement créateur (starter/créa/pro, voir config/hubConfig.js) : le
--    créateur peut désormais payer directement, le palier s'active tout seul
--    après confirmation réelle du paiement — jusqu'ici il fallait que l'admin
--    confirme à la main après avoir vérifié un virement/MonCash manuel. Le
--    bouton "Demander ce palier" (activation manuelle) reste disponible pour
--    les moyens de paiement hors de ces 4 passerelles.
--
-- 2) Mission à fonds bloqués (escrow_missions) : le financement ("fund") peut
--    désormais être un vrai paiement du client-marque, vérifié comme pour une
--    facture (jamais de confiance dans une simple redirection). La LIBÉRATION
--    des fonds vers le créateur ("release") reste une action manuelle de
--    l'admin — aucun rail de paiement SORTANT (payout) n'existe dans ce
--    projet, seulement des rails d'ENCAISSEMENT. Payer réellement le créateur
--    (virement, MonCash send-money...) doit se faire hors de ce système avant
--    de cliquer "release".
ALTER TABLE subscriptions ADD COLUMN payment_provider TEXT CHECK (payment_provider IS NULL OR payment_provider IN ('stripe', 'paypal', 'moncash', 'natcash'));
ALTER TABLE subscriptions ADD COLUMN payment_url TEXT;

ALTER TABLE escrow_missions ADD COLUMN payment_provider TEXT CHECK (payment_provider IS NULL OR payment_provider IN ('stripe', 'paypal', 'moncash', 'natcash'));
ALTER TABLE escrow_missions ADD COLUMN payment_url TEXT;
