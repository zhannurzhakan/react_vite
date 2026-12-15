import { describe, expect, it } from 'vitest'
import { createNodeD1 } from '../../dev/node-d1.ts'
import { monthEnd } from '../../shared/metrics.ts'
import { DEFAULT_SEED } from './generate.ts'
import { ensureSeeded, seed_synthetic_data } from './index.ts'

const count = async (db: ReturnType<typeof createNodeD1>, table: string) =>
  (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())?.n

const dump = async (db: ReturnType<typeof createNodeD1>) =>
  (await db.prepare('SELECT * FROM employees ORDER BY employee_no').all()).results

describe('seed_synthetic_data', () => {
  it('записывает 5 подразделений, 200 сотрудников и 60 срезов', async () => {
    const db = createNodeD1()
    const result = await seed_synthetic_data(db, { reset: false, seed: DEFAULT_SEED })
    expect(result).toEqual({ seed: DEFAULT_SEED, employees: 200, snapshots: 60 })
    expect(await count(db, 'org_units')).toBe(5)
    expect(await count(db, 'employees')).toBe(200)
    expect(await count(db, 'monthly_snapshots')).toBe(60)
  })

  it('численность в срезе в базе совпадает с подсчётом по сотрудникам (SQL)', async () => {
    const db = createNodeD1()
    await seed_synthetic_data(db, { seed: 7 })
    const { results } = await db
      .prepare('SELECT month, unit_id, headcount, fot FROM monthly_snapshots')
      .all<{ month: string; unit_id: number; headcount: number; fot: number }>()
    expect(results).toHaveLength(60)
    for (const snapshot of results) {
      const end = monthEnd(snapshot.month)
      const direct = await db
        .prepare(
          `SELECT count(*) AS n, coalesce(sum(salary), 0) AS fot FROM employees
           WHERE unit_id = ? AND hire_date <= ? AND (term_date IS NULL OR term_date >= ?)`,
        )
        .bind(snapshot.unit_id, end, end)
        .first<{ n: number; fot: number }>()
      expect(snapshot.headcount).toBe(direct?.n)
      expect(snapshot.fot).toBe(direct?.fot)
    }
  })

  it('повторный запуск без reset не создаёт дублей', async () => {
    const db = createNodeD1()
    await seed_synthetic_data(db, { seed: 5 })
    await seed_synthetic_data(db, { seed: 5 })
    expect(await count(db, 'employees')).toBe(200)
    expect(await count(db, 'monthly_snapshots')).toBe(60)
  })

  it('одинаковый seed после reset даёт те же данные, другой seed — другие', async () => {
    const db = createNodeD1()
    await seed_synthetic_data(db, { seed: 11 })
    const first = await dump(db)
    await seed_synthetic_data(db, { reset: true, seed: 11 })
    expect(await dump(db)).toEqual(first)
    await seed_synthetic_data(db, { reset: true, seed: 12 })
    expect(await dump(db)).not.toEqual(first)
    expect(await count(db, 'employees')).toBe(200)
  })

  it('отвергает нецелый seed', async () => {
    await expect(seed_synthetic_data(createNodeD1(), { seed: 1.5 })).rejects.toThrow()
  })
})

describe('ensureSeeded: автосоздание данных', () => {
  it('заполняет пустую базу и не трогает непустую', async () => {
    const db = createNodeD1()
    expect(await ensureSeeded(db)).toBe(true)
    expect(await ensureSeeded(db)).toBe(false)
    expect(await count(db, 'employees')).toBe(200)
  })

  it('два одновременных запроса к пустой базе не дают дублей', async () => {
    const db = createNodeD1()
    await Promise.all([ensureSeeded(db), ensureSeeded(db), ensureSeeded(db)])
    expect(await count(db, 'org_units')).toBe(5)
    expect(await count(db, 'employees')).toBe(200)
    expect(await count(db, 'monthly_snapshots')).toBe(60)
  })
})
