import { useState } from 'react'
import { HR_TOPICS, mainQuestions, topicIsReady, type HrTopic } from '../../shared/questions.ts'
import { Button } from '@/components/ui/button'

// Темы, на которые консультант отвечает сейчас, идут первыми; остальные (нет данных) после них.
const TOPICS = [...HR_TOPICS.filter(topicIsReady), ...HR_TOPICS.filter((topic) => !topicIsReady(topic))]

/**
 * Подсказки: темы HR-аналитики, у выбранной главные вопросы. Вопрос, на который есть данные, отправляется
 * одним нажатием; остальные показаны серым как план развития и модели не уходят.
 */
export function TopicHints({ disabled, onAsk }: { disabled: boolean; onAsk: (question: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const topic: HrTopic | undefined = TOPICS.find((item) => item.id === openId)

  const questions = topic ? (showAll ? topic.questions : mainQuestions(topic)) : []
  const ready = topic ? topicIsReady(topic) : false

  return (
    <div className="grid gap-3">
      <div role="group" aria-label="Темы HR-аналитики" className="flex flex-wrap gap-2">
        {TOPICS.map((item) => (
          <Button
            key={item.id}
            variant={item.id === openId ? 'default' : 'outline'}
            size="sm"
            aria-pressed={item.id === openId}
            className={topicIsReady(item) ? undefined : 'text-muted-foreground'}
            onClick={() => {
              setOpenId(item.id === openId ? null : item.id)
              setShowAll(false)
            }}
          >
            {item.title}
          </Button>
        ))}
      </div>

      {topic && (
        <section aria-label={topic.title} className="grid gap-2 rounded-md border bg-muted/40 p-3">
          <p className="text-sm">
            <span className="font-medium">{topic.title}.</span> <span className="text-muted-foreground">{topic.hint}</span>
          </p>
          {!ready && (
            <p className="text-sm text-muted-foreground">
              Для этой темы в платформе пока нет данных, консультант на такие вопросы не ответит. Это план развития.
            </p>
          )}
          <ul className="grid gap-1.5">
            {questions.map((question) => (
              <li key={question.text}>
                {question.ready ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    className="h-auto w-full justify-start py-1.5 text-left whitespace-normal"
                    onClick={() => onAsk(question.text)}
                  >
                    {question.text}
                  </Button>
                ) : (
                  <p className="px-3 py-1.5 text-sm text-muted-foreground">
                    {question.text} <span className="text-xs">· нужны данные</span>
                  </p>
                )}
              </li>
            ))}
          </ul>
          {topic.questions.length > mainQuestions(topic).length && (
            <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Только главные' : `Все вопросы темы (${topic.questions.length})`}
            </Button>
          )}
        </section>
      )}
    </div>
  )
}
