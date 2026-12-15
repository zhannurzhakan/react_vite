// Узкий интерфейс базы: ровно то, что используем у D1. Настоящий D1Database подходит
// под него структурно, а для локальной работы и тестов есть замена (dev/node-d1.ts).
export interface Statement {
  bind(...values: unknown[]): Statement
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<{ meta: { changes: number } }>
}

export interface Db {
  prepare(sql: string): Statement
  // Все запросы выполняются одной транзакцией: либо все, либо ни одного.
  batch(statements: Statement[]): Promise<{ results: unknown[] }[]>
}
