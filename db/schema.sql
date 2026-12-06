-- Conurtex WhatsApp AI-менеджер: маалымат базасы

CREATE TABLE IF NOT EXISTS contacts (
  id              BIGSERIAL PRIMARY KEY,
  wa_id           TEXT UNIQUE NOT NULL,          -- кардардын WhatsApp номери (996XXXXXXXXX)
  name            TEXT,                          -- WhatsApp профилиндеги аты
  status          TEXT NOT NULL DEFAULT 'new',   -- new | in_progress | handoff | won | lost
  ai_enabled      BOOLEAN NOT NULL DEFAULT TRUE, -- бот бул кардарга жооп береби
  need            TEXT,                          -- кардарга эмне керек (AI толтурат)
  lost_reason     TEXT,                          -- эмне үчүн сатылбай калды
  handoff_reason  TEXT,                          -- эмне үчүн адамга өткөрүлдү
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_inbound_at TIMESTAMPTZ,                   -- 24 сааттык терезе үчүн
  unread          INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id            BIGSERIAL PRIMARY KEY,
  contact_id    BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  direction     TEXT NOT NULL,                   -- in | out
  sender        TEXT NOT NULL,                   -- customer | ai | manager | system
  type          TEXT NOT NULL DEFAULT 'text',    -- text | audio | image | other
  body          TEXT NOT NULL DEFAULT '',
  wa_message_id TEXT UNIQUE,                     -- кайталанган webhookту болтурбоо үчүн
  status        TEXT,                            -- sent | delivered | read | failed
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_contact_idx ON messages(contact_id, created_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
