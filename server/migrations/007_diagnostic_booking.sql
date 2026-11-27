-- Verrouillage d'un vrai rendez-vous : des créneaux définis par l'admin, réservés
-- de façon atomique (impossible que deux prospects décrochent le même créneau —
-- voir la condition WHERE status='available' dans routes/neuroCloser.js).
CREATE TABLE appointment_slots (
  id         SERIAL PRIMARY KEY,
  starts_at  TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 15,
  status     TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'booked', 'cancelled')),
  lead_id    INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  booked_at  TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_appointment_slots_status_starts ON appointment_slots(status, starts_at);

-- Le lead sait quel créneau il a réservé (affichage admin + évite les doublons si
-- le prospect revient sur la conversation).
ALTER TABLE leads ADD COLUMN appointment_slot_id INTEGER REFERENCES appointment_slots(id) ON DELETE SET NULL;
