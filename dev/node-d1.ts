// Замена D1 для локальной разработки и тестов: SQLite в памяти (встроен в Node, без файла).
// Нужна, потому что на старом macOS не запускается локальный рантайм Cloudflare.
// Повторяет только ту часть API D1, которую использует проект (см. worker/db.ts).
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import type { Db, Statement } from '../worker/db.ts'

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../migrations')

class NodeStatement implements Statement {
  readonly #statement: StatementSync
  readonly #values: SQLInputValue[]

  constructor(statement: StatementSync, values: SQLInputValue[] = []) {
    this.#statement = statement
    this.#values = values
  }

  bind(...values: unknown[]) {
    return new NodeStatement(this.#statement, values as SQLInputValue[])
  }

  async all<T>() {
    return { results: this.#statement.all(...this.#values) as T[] }
  }

  async first<T>() {
    return (this.#statement.get(...this.#values) as T | undefined) ?? null
  }

  async run() {
    return this.execute()
  }

  // Общая часть для run() и batch(): запрос с колонками читаем, остальные выполняем.
  execute() {
    if (this.#statement.columns().length > 0) {
      const results = this.#statement.all(...this.#values)
      return { results, meta: { changes: 0 } }
    }
    const { changes } = this.#statement.run(...this.#values)
    return { results: [], meta: { changes: Number(changes) } }
  }
}

export function createNodeD1({ migrationsDir = MIGRATIONS_DIR } = {}): Db {
  const database = new DatabaseSync(':memory:')

  // Миграции применяются по порядку имён файлов, как это делает `cf d1 migrations apply`.
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort()) {
    database.exec(readFileSync(path.join(migrationsDir, file), 'utf8'))
  }

  return {
    prepare: (sql) => new NodeStatement(database.prepare(sql)),
    async batch(statements) {
      database.exec('BEGIN')
      try {
        const results = statements.map((statement) => (statement as NodeStatement).execute())
        database.exec('COMMIT')
        return results
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
  }
}
