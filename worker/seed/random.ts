// Детерминированный генератор случайных чисел и работа с датами: одинаковый seed даёт одинаковый результат.

/** mulberry32: маленький быстрый генератор; seed — целое число. */
export function createRandom(seed: number) {
  let state = seed >>> 0

  function next() {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  return {
    /** Целое от min до max включительно. */
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    chance: (probability: number) => next() < probability,
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)],
    /** Центрированное отклонение в диапазоне ±spread/2. */
    jitter: (spread: number) => (next() - 0.5) * spread,
    /** Новый перемешанный массив (тасование Фишера — Йетса). */
    shuffle<T>(items: readonly T[]) {
      const result = [...items]
      for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1))
        ;[result[i], result[j]] = [result[j], result[i]]
      }
      return result
    },
  }
}

export type Random = ReturnType<typeof createRandom>

const DAY = 86_400_000
const toDays = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY
const fromDays = (days: number) => new Date(days * DAY).toISOString().slice(0, 10)

/** Случайная дата между from и to включительно (ISO). */
export const randomDate = (random: Random, from: string, to: string) =>
  fromDays(random.int(toDays(from), toDays(to)))

export const addDays = (date: string, days: number) => fromDays(toDays(date) + days)
