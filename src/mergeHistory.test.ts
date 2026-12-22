import { describe, expect, it } from 'vitest'
import type { ConsultantExchange, RaiseDraft } from '../shared/api.ts'
import { mergeHistory, type Shown } from './mergeHistory.ts'

const draft: RaiseDraft = { unit: 'ТОиР', percent: 10, payrollPerMonth: 6_882_000, costPerMonth: 688_200, costPerYear: 8_258_400 }
const server = (id: number, question = 'Заявка', answer = 'Черновик готов'): ConsultantExchange => ({
  id,
  createdAt: '2026-12-22T10:00:00Z',
  question,
  answer,
  calls: [],
})
const fresh = (id: number, extra: Partial<Shown> = {}): Shown => ({ ...server(id), saved: true, drafts: [draft], ...extra })
const keys = (items: Shown[]) => items.map((item) => item.key ?? item.id)

describe('mergeHistory: черновики переживают повторное открытие окна', () => {
  it('черновик переносится на серверную запись, а ключ остаётся прежним', () => {
    const [item] = mergeHistory([server(7)], [fresh(-100)])
    expect(item).toMatchObject({ id: 7, key: -100, drafts: [draft] })
  })

  it('и на третьем открытии: запись уже серверная, находится по id', () => {
    const second = mergeHistory([server(7)], [fresh(-100)])
    const [item] = mergeHistory([server(7)], second)
    expect(item).toMatchObject({ id: 7, key: -100, drafts: [draft] })
  })

  it('у одинаковых вопросов каждый черновик достаётся своей записи, записи без черновика его не получают', () => {
    const merged = mergeHistory([server(1), server(2), server(3)], [fresh(-200), fresh(-100)])
    expect(merged.map((item) => Boolean(item.drafts))).toEqual([false, true, true])
    expect(keys(merged)).toEqual([1, -200, -100])
  })

  it('чужой вопрос или другой ответ черновик не получает', () => {
    const merged = mergeHistory([server(1, 'Привет', 'Здравствуйте')], [fresh(-100)])
    expect(merged[0].drafts).toBeUndefined()
  })

  it('не запомненный ответ остаётся в конце вместе с черновиком и не приклеивается к старой записи', () => {
    const merged = mergeHistory([server(1)], [fresh(-100, { saved: false })])
    expect(merged.map((item) => item.id)).toEqual([1, -100])
    expect(merged[0].drafts).toBeUndefined()
    expect(merged[1].drafts).toEqual([draft])
  })

  it('запомненный ответ без черновика заменяется серверным и не задваивается', () => {
    const merged = mergeHistory([server(1)], [fresh(-100, { drafts: undefined })])
    expect(merged.map((item) => item.id)).toEqual([1])
  })
})
