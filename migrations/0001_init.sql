-- Схема HR-аналитики. Даты хранятся как текст ISO: 'YYYY-MM-DD', месяцы как 'YYYY-MM'.
-- Суммы в тенге, целыми числами. ФИО не хранятся: сотрудник известен только по номеру.

CREATE TABLE org_units (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE employees (
  -- PRIMARY KEY даёт уникальность номера: повторная вставка (например, из двух
  -- одновременных запросов) не создаёт дубль.
  employee_no TEXT PRIMARY KEY,
  unit_id     INTEGER NOT NULL REFERENCES org_units (id),
  grade       TEXT NOT NULL CHECK (grade IN ('G1', 'G2', 'G3', 'G4', 'G5')),
  position    TEXT NOT NULL,
  hire_date   TEXT NOT NULL,
  -- Дата увольнения: NULL, пока человек работает.
  term_date   TEXT,
  term_type   TEXT NOT NULL DEFAULT 'none' CHECK (term_type IN ('voluntary', 'involuntary', 'none')),
  salary      INTEGER NOT NULL CHECK (salary > 0),
  salary_min  INTEGER NOT NULL,
  salary_mid  INTEGER NOT NULL,
  salary_max  INTEGER NOT NULL,
  -- Тип увольнения и дата либо оба заданы, либо оба пусты.
  CHECK ((term_date IS NULL) = (term_type = 'none')),
  CHECK (term_date IS NULL OR term_date >= hire_date),
  CHECK (salary_min <= salary_mid AND salary_mid <= salary_max)
);

CREATE INDEX employees_unit_id ON employees (unit_id);

-- Срез по подразделению на конец месяца; считается из employees.
CREATE TABLE monthly_snapshots (
  month        TEXT NOT NULL,
  unit_id      INTEGER NOT NULL REFERENCES org_units (id),
  headcount    INTEGER NOT NULL,
  hires        INTEGER NOT NULL,
  terminations INTEGER NOT NULL,
  fot          INTEGER NOT NULL,
  budget_fot   INTEGER NOT NULL,
  PRIMARY KEY (month, unit_id)
);
