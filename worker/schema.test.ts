import { describe, expect, it } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'

const employee = {
  employee_no: 'E0001',
  unit_id: 1,
  grade: 'G2',
  position: 'Инженер',
  hire_date: '2026-01-10',
  term_date: null as string | null,
  term_type: 'none',
  salary: 200_000,
  salary_min: 150_000,
  salary_mid: 200_000,
  salary_max: 250_000,
}

async function database() {
  const db = createNodeD1()
  await db.prepare("INSERT INTO org_units (id, name) VALUES (1, 'ТОиР')").run()
  return db
}

function insert(db: Awaited<ReturnType<typeof database>>, row: typeof employee, verb = 'INSERT') {
  const columns = Object.keys(row)
  return db
    .prepare(`${verb} INTO employees (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`)
    .bind(...Object.values(row))
    .run()
}

describe('схема D1', () => {
  it('миграции создают таблицы данных, демо-данные тем и память консультанта', async () => {
    const { results } = await createNodeD1()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all<{ name: string }>()
    expect(results.map((row) => row.name)).toEqual(['consultant_messages', 'employee_extras', 'employees', 'hiring_funnel', 'market_pay', 'monthly_snapshots', 'org_units', 'unit_quarters'])
  })

  it('номер сотрудника уникален, INSERT OR IGNORE не создаёт дубль', async () => {
    const db = await database()
    await insert(db, employee)
    await expect(insert(db, employee)).rejects.toThrow(/UNIQUE|constraint/i)

    const ignored = await insert(db, employee, 'INSERT OR IGNORE')
    expect(ignored.meta.changes).toBe(0)
    const count = await db.prepare('SELECT count(*) AS n FROM employees').first<{ n: number }>()
    expect(count?.n).toBe(1)
  })

  it('отвергает неверный грейд, тип увольнения и несогласованную дату увольнения', async () => {
    const db = await database()
    await expect(insert(db, { ...employee, grade: 'G9' })).rejects.toThrow()
    await expect(insert(db, { ...employee, term_type: 'fired' })).rejects.toThrow()
    // Тип увольнения без даты и дата без типа.
    await expect(insert(db, { ...employee, term_type: 'voluntary' })).rejects.toThrow()
    await expect(insert(db, { ...employee, term_date: '2026-03-01' })).rejects.toThrow()
    // Уволен раньше, чем принят.
    await expect(
      insert(db, { ...employee, term_date: '2026-01-01', term_type: 'voluntary' }),
    ).rejects.toThrow()
    // Вилка оклада перепутана.
    await expect(insert(db, { ...employee, salary_min: 300_000 })).rejects.toThrow()
  })

  it('не принимает сотрудника из несуществующего подразделения', async () => {
    const db = await database()
    await expect(insert(db, { ...employee, unit_id: 99 })).rejects.toThrow()
  })

  it('batch откатывается целиком, если один запрос упал', async () => {
    const db = await database()
    await expect(
      db.batch([
        db.prepare("INSERT INTO org_units (id, name) VALUES (2, 'Бэк-офис')"),
        db.prepare("INSERT INTO org_units (id, name) VALUES (3, 'ТОиР')"),
      ]),
    ).rejects.toThrow()
    const count = await db.prepare('SELECT count(*) AS n FROM org_units').first<{ n: number }>()
    expect(count?.n).toBe(1)
  })
})
