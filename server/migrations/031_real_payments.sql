-- Paiements réels (cahier des charges, socle technique universel : "Intégration
-- de paiements et abonnements — connexion aux passerelles internationales
-- (Stripe, PayPal, cartes virtuelles) et locales pour gérer les paiements
-- uniques, récurrents (MRR) et les commissions"). Jusqu'ici, AUCUNE passerelle
-- de paiement réelle n'existait — une facture "payée" ne l'était que parce que
-- l'admin cliquait "Marquer payée" à la main. Ici, le client peut réellement
-- payer en ligne, et la facture passe "payée" automatiquement (webhook Stripe)
-- ou après vérification serveur (PayPal capture, MonCash RetrieveOrderPayment).
ALTER TABLE invoices ADD COLUMN payment_provider TEXT CHECK (payment_provider IS NULL OR payment_provider IN ('stripe', 'paypal', 'moncash'));
ALTER TABLE invoices ADD COLUMN payment_reference TEXT; -- id Stripe Checkout Session / PayPal Order / MonCash orderId
ALTER TABLE invoices ADD COLUMN payment_url TEXT; -- lien d'encaissement hébergé, affiché au client tant qu'il n'a pas payé

-- Journal de traçabilité brut (webhooks Stripe, réponses PayPal/MonCash) — utile
-- pour déboguer un paiement contesté sans dépendre uniquement du statut final de
-- la facture. Ne contient jamais de secret (clé API, token) — seulement ce que
-- le fournisseur de paiement a renvoyé sur CETTE transaction précise.
CREATE TABLE payment_events (
  id          SERIAL PRIMARY KEY,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  provider    TEXT NOT NULL CHECK (provider IN ('stripe', 'paypal', 'moncash')),
  event_type  TEXT NOT NULL, -- ex: 'session_created', 'checkout.session.completed', 'order_captured', 'verified'
  raw_payload JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payment_events_invoice ON payment_events(invoice_id, created_at);
