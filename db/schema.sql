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

-- ---------- Заказдар (цехтин өндүрүш тактасы) ----------
CREATE TABLE IF NOT EXISTS staff (
  id         BIGSERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  role       TEXT NOT NULL,                     -- mgr | design | print | cal | sew
  wa_id      TEXT NOT NULL,                     -- кабар бара турган WhatsApp номери
  token      TEXT UNIQUE NOT NULL,              -- жеке шилтеме: /w/{token}
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_wa_active_idx ON staff(wa_id) WHERE active;

CREATE TABLE IF NOT EXISTS orders (
  id         BIGSERIAL PRIMARY KEY,
  contact_id BIGINT REFERENCES contacts(id) ON DELETE SET NULL,
  client     TEXT NOT NULL,
  phone      TEXT NOT NULL DEFAULT '',
  what       TEXT NOT NULL,
  qty        TEXT NOT NULL,
  route      TEXT[] NOT NULL,                   -- ушул заказ өтө турган этаптар
  stage      TEXT NOT NULL DEFAULT 'new',
  taken_by   BIGINT REFERENCES staff(id),
  due        DATE NOT NULL,
  total      INT NOT NULL CHECK (total >= 0),
  paid       INT NOT NULL DEFAULT 0 CHECK (paid >= 0 AND paid <= total),
  debt_due   DATE,                              -- карызды төлөй турган күнү
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  done_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_stage_idx ON orders(stage, due);

CREATE TABLE IF NOT EXISTS order_events (
  id         BIGSERIAL PRIMARY KEY,
  order_id   BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'info',      -- info | note | money (money цехке көрүнбөйт)
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_idx ON order_events(order_id, id);

-- Заказ боюнча кеткен WhatsApp кабарлары: кызматкер жооп берсе (reply), кайсы заказ экенин ушундан билебиз
CREATE TABLE IF NOT EXISTS order_msgs (
  wa_message_id TEXT PRIMARY KEY,
  order_id      BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  recipient     TEXT NOT NULL
);

-- Эскертмелер: этапка качан келди жана канча жолу эскертилди
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stage_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE orders ADD COLUMN IF NOT EXISTS nudges INT NOT NULL DEFAULT 0;


-- ---------- Сүрөттөр жана макеттер. Файлдын өзү жабык Vercel Blob'до, бул жерде дареги гана ----------
CREATE TABLE IF NOT EXISTS files (
  id         BIGSERIAL PRIMARY KEY,
  contact_id BIGINT REFERENCES contacts(id) ON DELETE SET NULL, -- ким жиберди (WhatsApp'тан келсе)
  message_id BIGINT REFERENCES messages(id) ON DELETE SET NULL,
  path       TEXT UNIQUE NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  mime       TEXT NOT NULL,
  size       BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_contact_idx ON files(contact_id, id);

CREATE TABLE IF NOT EXISTS order_files (
  order_id   BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  file_id    BIGINT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,                     -- ref (кардардан) | design (макет) | print (печать файлы) | work (цехтен)
  ver        INT NOT NULL DEFAULT 0,            -- макеттин варианты
  added_by   TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (order_id, file_id)
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS ver INT NOT NULL DEFAULT 1;       -- макеттин азыркы варианты
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sent_ver INT NOT NULL DEFAULT 0;  -- кардарга жөнөтүлгөн вариант
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ok_ver INT NOT NULL DEFAULT 0;    -- бекитилген вариант
ALTER TABLE orders ADD COLUMN IF NOT EXISTS fix_at TIMESTAMPTZ;               -- кардар «Оңдоо керек» басты, сөзүн күтүп жатабыз

-- Печать файлы кайда сакталганы (шилтеме же папканын жолу)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_link TEXT;
