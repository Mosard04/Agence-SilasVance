-- Intégration WhatsApp Business Cloud API (Meta) — code complet et testable
-- maintenant, activable dès que de vraies clés Meta Business existent (même
-- principe que Stripe/PayPal/MonCash/Natcash : jamais bloqué par l'absence de
-- clés réelles, voir server/lib/whatsapp.js).
CREATE TABLE whatsapp_messages (
  id              SERIAL PRIMARY KEY,
  direction       TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  wa_message_id   TEXT,
  from_number     TEXT NOT NULL,
  to_number       TEXT NOT NULL,
  body            TEXT NOT NULL DEFAULT '',
  raw_payload     JSONB NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_whatsapp_messages_created ON whatsapp_messages(created_at DESC);
