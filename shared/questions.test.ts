import { describe, expect, it } from 'vitest'
import { HR_TOPICS, mainQuestions, topicIsReady } from './questions.ts'
import { CONSULTANT_MAX_QUESTION } from './types.ts'

const all = HR_TOPICS.flatMap((topic) => topic.questions)

describe('каталог вопросов HR-аналитики', () => {
  it('у тем уникальные id и названия', () => {
    expect(new Set(HR_TOPICS.map((topic) => topic.id)).size).toBe(HR_TOPICS.length)
    expect(new Set(HR_TOPICS.map((topic) => topic.title)).size).toBe(HR_TOPICS.length)
  })

  it('вопросы не повторяются и помещаются в лимит консультанта', () => {
    expect(new Set(all.map((question) => question.text)).size).toBe(all.length)
    for (const { text } of all) {
      expect(text.trim()).toBe(text)
      expect(Array.from(text).length).toBeGreaterThan(5)
      expect(Array.from(text).length).toBeLessThanOrEqual(CONSULTANT_MAX_QUESTION)
    }
  })

  it('у каждой темы три главных вопроса', () => {
    for (const topic of HR_TOPICS) expect(mainQuestions(topic), topic.title).toHaveLength(3)
  })

  it('в темах, где консультант отвечает, главные вопросы тоже отвечаемые: на них не придётся нажимать зря', () => {
    for (const topic of HR_TOPICS.filter(topicIsReady)) {
      for (const question of mainQuestions(topic)) expect(question.ready, question.text).toBe(true)
    }
  })

  it('есть и отвечаемые темы, и план развития', () => {
    expect(HR_TOPICS.filter(topicIsReady).length).toBeGreaterThanOrEqual(5)
    expect(HR_TOPICS.filter((topic) => !topicIsReady(topic)).length).toBeGreaterThanOrEqual(5)
    expect(all.length).toBeGreaterThan(60)
  })
})
