-- Abonnements récurrents clients (cahier des charges, section 1 "Modèle
-- économique" : "Modèle hybride combinant des prestations de services sur
-- mesure, des ABONNEMENTS RÉCURRENTS (CRM, automatisation, gestion digitale), et
-- la sous-location d'outils/agents IA"). Les deux autres flux de revenus
-- existaient déjà (contrats ponctuels acompte+solde — migration 024 ; sous-
-- location d'agents IA — migration 020) ; celui-ci manquait entièrement.
--
-- Nommée "client_subscriptions" et PAS "subscriptions" : cette dernière table
-- existe déjà (voir migrations/001_init.sql, routes/hub.js) pour les abonnements
-- des CRÉATEURS du Hub (creator_id, plan, provider_ref) — concept totalement
-- différent (plan d'accès influenceur vs facturation récurrente d'un client
-- payant), qui aurait collisionné si réutilisé tel quel.
--
-- Facturation mécanique, pas de jugement IA à valider (contrairement aux
-- brouillons de relance/cold-email) : une facture d'abonnement est générée
-- automatiquement selon des termes que l'admin a lui-même configurés à la
-- création — rien à faire valider par un humain à chaque cycle, c'est
-- justement le but (éliminer la facture manuelle répétitive).
CREATE TABLE client_subscriptions (
  id                SERIAL PRIMARY KEY,
  client_id         INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  label             TEXT NOT NULL, -- ex: "CRM mensuel", "Automatisation WhatsApp", "Gestion digitale"
  amount_usd        NUMERIC(10,2) NOT NULL CHECK (amount_usd > 0),
  currency          TEXT NOT NULL DEFAULT 'USD',
  billing_cycle     TEXT NOT NULL DEFAULT 'mensuel' CHECK (billing_cycle IN ('mensuel', 'trimestriel', 'annuel')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  next_billing_date DATE NOT NULL,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at      TIMESTAMPTZ,
  last_invoice_id   INTEGER REFERENCES invoices(id) ON DELETE SET NULL
);
CREATE INDEX idx_client_subscriptions_client ON client_subscriptions(client_id);
CREATE INDEX idx_client_subscriptions_billing ON client_subscriptions(status, next_billing_date);

-- Une facture générée par un abonnement a besoin de son propre "kind" (ni
-- acompte, ni solde, ni facture ponctuelle) — étend la contrainte existante
-- (voir migrations/024_invoice_deposits.sql) plutôt que d'en recréer une table
-- séparée : une facture reste une facture, peu importe ce qui l'a déclenchée.
ALTER TABLE invoices DROP CONSTRAINT invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check CHECK (kind IN ('deposit', 'balance', 'full', 'subscription'));
ALTER TABLE invoices ADD COLUMN subscription_id INTEGER REFERENCES client_subscriptions(id) ON DELETE SET NULL;
