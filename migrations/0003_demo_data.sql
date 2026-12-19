-- Демо-данные для всех тем HR-аналитики. Всё синтетическое; ФИО нет, сотрудник известен только по номеру.
-- Данные по сотрудникам лежат отдельной таблицей: основная схема employees не менялась.
CREATE TABLE employee_extras (
  employee_no          TEXT PRIMARY KEY REFERENCES employees (employee_no),
  gender               TEXT NOT NULL CHECK (gender IN ('F', 'M')),
  birth_year           INTEGER NOT NULL,
  -- Оценка по итогам года, 1–5.
  performance          INTEGER NOT NULL CHECK (performance BETWEEN 1 AND 5),
  training_hours       INTEGER NOT NULL,
  -- Повышений и переводов за 12 месяцев.
  promotions           INTEGER NOT NULL,
  ready_for_promotion  INTEGER NOT NULL CHECK (ready_for_promotion IN (0, 1)),
  absence_days         INTEGER NOT NULL,
  -- Сверхурочные, часов в месяц в среднем.
  overtime_hours       INTEGER NOT NULL,
  unused_vacation_days INTEGER NOT NULL,
  -- Риск ухода; у уволенных пусто.
  attrition_risk       TEXT CHECK (attrition_risk IN ('low', 'medium', 'high')),
  is_critical          INTEGER NOT NULL CHECK (is_critical IN (0, 1)),
  has_successor        INTEGER NOT NULL CHECK (has_successor IN (0, 1)),
  -- Причина увольнения; у работающих пусто.
  term_reason          TEXT,
  hire_source          TEXT NOT NULL,
  time_to_fill_days    INTEGER NOT NULL,
  hire_cost            INTEGER NOT NULL,
  -- Оценка адаптации 1–5 и за сколько месяцев вышел на норму: только у принятых в последние 12 месяцев.
  onboarding_score     INTEGER,
  ramp_months          INTEGER,
  -- Оклад 12 месяцев назад; пусто, если тогда ещё не работал.
  salary_prev          INTEGER,
  -- Льготы через запятую.
  benefits             TEXT NOT NULL
);

-- Опросы и результаты подразделения по кварталам.
CREATE TABLE unit_quarters (
  unit_id      INTEGER NOT NULL REFERENCES org_units (id),
  quarter      TEXT NOT NULL,
  revenue      INTEGER NOT NULL,
  enps         INTEGER NOT NULL,
  -- Индекс вовлечённости, %.
  engagement   INTEGER NOT NULL,
  -- Индекс производительности: 100 — базовый уровень.
  productivity INTEGER NOT NULL,
  top_request  TEXT NOT NULL,
  PRIMARY KEY (unit_id, quarter)
);

-- Воронка найма за последние 12 месяцев: сколько человек дошло до каждого этапа.
CREATE TABLE hiring_funnel (
  unit_id    INTEGER NOT NULL REFERENCES org_units (id),
  stage      TEXT NOT NULL,
  position   INTEGER NOT NULL,
  candidates INTEGER NOT NULL,
  PRIMARY KEY (unit_id, stage)
);

-- Рыночная середина вилки по грейду.
CREATE TABLE market_pay (
  grade      TEXT PRIMARY KEY CHECK (grade IN ('G1', 'G2', 'G3', 'G4', 'G5')),
  market_mid INTEGER NOT NULL
);
