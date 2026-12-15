// Запись синтетических данных в D1. Генерация пишет в базу, а API только читает.
import type { Db } from '../db.ts'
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
      db.prepare('DELETE FROM monthly_snapshots'),
      db.prepare('DELETE FROM employees'),
      db.prepare('DELETE FROM org_units'),
    )
  }
  statements.push(
    db.prepare(INSERT_UNITS).bind(JSON.stringify(data.orgUnits)),
    db.prepare(INSERT_EMPLOYEES).bind(JSON.stringify(data.employees)),
    db.prepare(INSERT_SNAPSHOTS).bind(JSON.stringify(data.snapshots)),
  )
  await db.batch(statements)

  return { seed, employees: data.employees.length, snapshots: data.snapshots.length }
}

/** Если база пустая, создаёт данные. Безопасно при одновременных запросах: дубли исключены. */
export async function ensureSeeded(db: Db) {
  const row = await db.prepare('SELECT count(*) AS n FROM employees').first<{ n: number }>()
  if ((row?.n ?? 0) > 0) return false
  await seed_synthetic_data(db, { reset: false, seed: DEFAULT_SEED })
  return true
}
