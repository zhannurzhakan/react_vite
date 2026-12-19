-- Память консультанта: каждый вопрос пользователя и ответ на него, по одному идентификатору браузера.
-- ФИО и логинов нет: client_id это случайный UUID, который сайт создаёт сам и хранит в localStorage.
CREATE TABLE consultant_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id   TEXT NOT NULL,
  -- UTC, ISO 8601: '2026-12-18T10:04:00.000Z'.
  created_at  TEXT NOT NULL,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  -- Журнал вызовов функций (ConsultantCall[]) JSON-строкой.
  calls       TEXT NOT NULL,
  -- Вопрос и ответ в нижнем регистре: SQLite ищет без учёта регистра только латиницу, а у нас русский.
  search_text TEXT NOT NULL
);

CREATE INDEX consultant_messages_client ON consultant_messages (client_id, id);
