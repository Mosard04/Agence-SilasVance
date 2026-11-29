-- Portefeuille Zile Group ("KAYIT Wallet") + 4e passerelle de paiement Natcash.
--
-- Cadrage retenu après clarification avec le client (2026-11-25) : le concept
-- de "KAYIT / Mache Konbit" évoqué n'est PAS un service tiers réel — c'est un
-- concept qu'on invente nous-mêmes, à l'intérieur de l'architecture existante.
-- Implémentation : un solde prépayé propre à Zile Group. Le client recharge ce
-- solde via une passerelle RÉELLE déjà vérifiée (Stripe/PayPal/MonCash/Natcash)
-- et reçoit un bonus promotionnel de 15% sur le montant rechargé une fois le
-- paiement réel confirmé par nos propres flux déjà testés (jamais de valeur
-- créée sur la base d'un simple retour de redirection ou d'un webhook externe
-- non vérifié). Le solde se dépense ensuite 1 pour 1 sur les factures.
ALTER TABLE invoices DROP CONSTRAINT invoices_payment_provider_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_payment_provider_check
  CHECK (payment_provider IS NULL OR payment_provider IN ('stripe', 'paypal', 'moncash', 'natcash', 'wallet'));

ALTER TABLE payment_events DROP CONSTRAINT payment_events_provider_check;
ALTER TABLE payment_events ADD CONSTRAINT payment_events_provider_check
  CHECK (provider IN ('stripe', 'paypal', 'moncash', 'natcash', 'wallet'));

CREATE TABLE client_wallets (
  client_id   INTEGER PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
  balance_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Une ligne par tentative de recharge. 'pending' tant que la passerelle choisie
-- n'a pas confirmé le paiement réel — jamais crédité avant 'completed' (même
-- discipline que invoices.status, voir routes/invoices.js).
CREATE TABLE wallet_topups (
  id                SERIAL PRIMARY KEY,
  client_id         INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  provider          TEXT NOT NULL CHECK (provider IN ('stripe', 'paypal', 'moncash', 'natcash')),
  amount_usd        NUMERIC(12,2) NOT NULL CHECK (amount_usd > 0),
  bonus_usd         NUMERIC(12,2) NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  payment_reference TEXT,
  payment_url       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at      TIMESTAMPTZ
);

-- Grand livre append-only du portefeuille (même logique de transparence que
-- payment_events pour les factures) : chaque recharge créditée et chaque
-- dépense sur facture laisse une trace, avec le solde résultant à ce moment-là.
CREATE TABLE wallet_transactions (
  id                SERIAL PRIMARY KEY,
  client_id         INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  topup_id          INTEGER REFERENCES wallet_topups(id) ON DELETE SET NULL,
  invoice_id        INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
  type              TEXT NOT NULL CHECK (type IN ('topup', 'spend')),
  amount_usd        NUMERIC(12,2) NOT NULL, -- positif pour topup, négatif pour spend
  balance_after_usd NUMERIC(12,2) NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wallet_transactions_client ON wallet_transactions(client_id, created_at);
