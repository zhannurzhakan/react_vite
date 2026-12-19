// Запись синтетических данных в D1. Генерация пишет в базу, а API только читает.
import type { Db } from '../db.ts'
import type { Employee, OrgUnit } from '../../shared/types.ts'
import { deriveDemo } from './demo.ts'
import { DEFAULT_SEED, generateDataset } from './generate.ts'

// Данные уходят в базу одним JSON-параметром, поэтому запросов мало (лимиты D1 на число
// запросов и параметров не мешают), а SQL остаётся с параметрами, без склейки строк.
// INSERT OR IGNORE: повторная или одновременная вставка тех же строк не создаёт дублей.
const INSERT_UNITS = `
  INSERT OR IGNORE INTO org_units (id, name)
  SELECT json_extract(value, '$.id'), json_extract(value, '$.name')
  FROM json_each(?)`

const INSERT_EMPLOYEES = `
  INSERT OR IGNORE INTO employees
    (employee_no, unit_id, grade, position, hire_date, term_date, term_type, salary, salary_min, salary_mid, salary_max)
  SELECT
    json_extract(value, '$.employee_no'), json_extract(value, '$.unit_id'), json_extract(value, '$.grade'),
    json_extract(value, '$.position'), json_extract(value, '$.hire_date'), json_extract(value, '$.term_date'),
    json_extract(value, '$.term_type'), json_extract(value, '$.salary'), json_extract(value, '$.salary_min'),
    json_extract(value, '$.salary_mid'), json_extract(value, '$.salary_max')
  FROM json_each(?)`

const INSERT_SNAPSHOTS = `
  INSERT OR IGNORE INTO monthly_snapshots (month, unit_id, headcount, hires, terminations, fot, budget_fot)
  SELECT
    json_extract(value, '$.month'), json_extract(value, '$.unit_id'), json_extract(value, '$.headcount'),
    json_extract(value, '$.hires'), json_extract(value, '$.terminations'), json_extract(value, '$.fot'),
    json_extract(value, '$.budget_fot')
  FROM json_each(?)`

// Демо-данные для тем HR-аналитики (worker/seed/demo.ts): тот же приём, один JSON-параметр на таблицу.
const INSERT_EXTRAS = `
  INSERT OR IGNORE INTO employee_extras
    (employee_no, gender, birth_year, performance, training_hours, promotions, ready_for_promotion, absence_days,
     overtime_hours, unused_vacation_days, attrition_risk, is_critical, has_successor, term_reason, hire_source,
     time_to_fill_days, hire_cost, onboarding_score, ramp_months, salary_prev, benefits)
  SELECT
    json_extract(value, '$.employee_no'), json_extract(value, '$.gender'), json_extract(value, '$.birth_year'),
    json_extract(value, '$.performance'), json_extract(value, '$.training_hours'), json_extract(value, '$.promotions'),
    json_extract(value, '$.ready_for_promotion'), json_extract(value, '$.absence_days'), json_extract(value, '$.overtime_hours'),
    json_extract(value, '$.unused_vacation_days'), json_extract(value, '$.attrition_risk'), json_extract(value, '$.is_critical'),
    json_extract(value, '$.has_successor'), json_extract(value, '$.term_reason'), json_extract(value, '$.hire_source'),
    json_extract(value, '$.time_to_fill_days'), json_extract(value, '$.hire_cost'), json_extract(value, '$.onboarding_score'),
    json_extract(value, '$.ramp_months'), json_extract(value, '$.salary_prev'), json_extract(value, '$.benefits')
  FROM json_each(?)`

const INSERT_QUARTERS = `
  INSERT OR IGNORE INTO unit_quarters (unit_id, quarter, revenue, enps, engagement, productivity, top_request)
  SELECT
    json_extract(value, '$.unit_id'), json_extract(value, '$.quarter'), json_extract(value, '$.revenue'),
    json_extract(value, '$.enps'), json_extract(value, '$.engagement'), json_extract(value, '$.productivity'),
    json_extract(value, '$.top_request')
  FROM json_each(?)`

const INSERT_FUNNEL = `
  INSERT OR IGNORE INTO hiring_funnel (unit_id, stage, position, candidates)
  SELECT json_extract(value, '$.unit_id'), json_extract(value, '$.stage'), json_extract(value, '$.position'), json_extract(value, '$.candidates')
  FROM json_each(?)`

const INSERT_MARKET = `
  INSERT OR IGNORE INTO market_pay (grade, market_mid)
  SELECT json_extract(value, '$.grade'), json_extract(value, '$.market_mid')
  FROM json_each(?)`

/** Порции по 50 сотрудников: один параметр с JSON всех двухсот был бы слишком большим для D1. */
const EXTRAS_CHUNK = 50

function demoStatements(db: Db, units: OrgUnit[], employees: Employee[], seed: number) {
  const demo = deriveDemo(units, employees, seed)
  const extras = Array.from({ length: Math.ceil(demo.extras.length / EXTRAS_CHUNK) }, (_, index) =>
    db.prepare(INSERT_EXTRAS).bind(JSON.stringify(demo.extras.slice(index * EXTRAS_CHUNK, (index + 1) * EXTRAS_CHUNK))),
  )
  return [
    ...extras,
    db.prepare(INSERT_QUARTERS).bind(JSON.stringify(demo.quarters)),
    db.prepare(INSERT_FUNNEL).bind(JSON.stringify(demo.funnel)),
    db.prepare(INSERT_MARKET).bind(JSON.stringify(demo.market)),
  ]
}

export interface SeedOptions {
  /** Сначала удалить все данные. Без этого строки только добавляются (дубли игнорируются). */
  reset?: boolean
  /** Одинаковый seed даёт одинаковые данные. */
  seed?: number
}

/** Заполняет базу синтетическими данными одним batch: либо всё, либо ничего. */
export async function seed_synthetic_data(db: Db, { reset = false, seed = DEFAULT_SEED }: SeedOptions = {}) {
  if (!Number.isSafeInteger(seed)) throw new Error('seed должен быть целым числом')

  const data = generateDataset(seed)
  const statements = []
  if (reset) {
    // Сначала дочерние таблицы, потом подразделения.
    statements.push(
      db.prepare('DELETE FROM employee_extras'),
      db.prepare('DELETE FROM unit_quarters'),
      db.prepare('DELETE FROM hiring_funnel'),
      db.prepare('DELETE FROM market_pay'),
      db.prepare('DELETE FROM monthly_snapshots'),
      db.prepare('DELETE FROM employees'),
      db.prepare('DELETE FROM org_units'),
    )
  }
  statements.push(
    db.prepare(INSERT_UNITS).bind(JSON.stringify(data.orgUnits)),
    db.prepare(INSERT_EMPLOYEES).bind(JSON.stringify(data.employees)),
    db.prepare(INSERT_SNAPSHOTS).bind(JSON.stringify(data.snapshots)),
    ...demoStatements(db, data.orgUnits, data.employees, seed),
  )
  await db.batch(statements)

  return { seed, employees: data.employees.length, snapshots: data.snapshots.length }
}

/**
 * Если база пустая, создаёт данные. Если сотрудники уже есть, а демо-данных для тем HR-аналитики нет (база создана
 * до их появления), досоздаёт их по тем же сотрудникам. Безопасно при одновременных запросах: дубли исключены.
 */
export async function ensureSeeded(db: Db) {
  const row = await db.prepare('SELECT count(*) AS n FROM employees').first<{ n: number }>()
  if ((row?.n ?? 0) === 0) {
    await seed_synthetic_data(db, { reset: false, seed: DEFAULT_SEED })
    return true
  }

  // Демо-данные тем: если миграции с их таблицами ещё нет в базе, сайт работает как раньше, а не падает.
  try {
    const extras = await db.prepare('SELECT count(*) AS n FROM employee_extras').first<{ n: number }>()
    if ((extras?.n ?? 0) < (row?.n ?? 0)) {
      const [units, employees] = await Promise.all([
        db.prepare('SELECT id, name FROM org_units ORDER BY id').all<OrgUnit>(),
        db.prepare('SELECT * FROM employees ORDER BY employee_no').all<Employee>(),
      ])
      await db.batch(demoStatements(db, units.results, employees.results, DEFAULT_SEED))
    }
  } catch (error) {
    console.error('Демо-данные тем недоступны (применена ли миграция 0003?)', error)
  }
  return false
}
