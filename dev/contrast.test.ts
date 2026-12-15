import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Проверяет контраст пар цветов прямо из src/index.css, чтобы правка палитры не сломала читаемость.
// Нормы WCAG 2.x: обычный текст 4,5:1, элементы графики и фокус 3:1.
const css = readFileSync('src/index.css', 'utf8') // тесты запускаются из корня проекта

function tokens(selector: string) {
  const start = css.indexOf(`${selector} {`)
  const block = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]))
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// [текст или знак, фон, минимальный контраст]
const TEXT: [string, string][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['primary-foreground', 'primary'],
  ['header-foreground', 'header'],
  ['brand-text', 'card'],
  ['danger', 'danger-bg'],
  ['warning', 'warning-bg'],
  ['success', 'success-bg'],
  ['danger', 'card'],
  ['warning', 'card'],
  ['success', 'card'],
]
const GRAPHICS: [string, string][] = [
  ['brand', 'card'],
  ['danger', 'card'],
  ['warning', 'card'],
  ['ring', 'background'],
]

describe.each([
  ['светлая тема', ':root'],
  ['тёмная тема', '.dark'],
])('контраст палитры, %s', (_name, selector) => {
  const t = tokens(selector)

  it.each(TEXT)('текст %s на %s: не меньше 4,5', (fg, bg) => {
    expect(t[fg], `нет токена ${fg}`).toBeDefined()
    expect(t[bg], `нет токена ${bg}`).toBeDefined()
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5)
  })

  it.each(GRAPHICS)('знак %s на %s: не меньше 3', (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(3)
  })
})
