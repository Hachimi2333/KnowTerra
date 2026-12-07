import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Prediction } from '@/lib/api'
import { LessonText } from './LessonText'

export function PredictionPrompt({ prediction, answer, onAnswer }: {
  prediction: Prediction
  answer: number | null
  onAnswer: (option: number) => void
}) {
  return (
    <section className="space-y-3 rounded-md border p-3 text-sm" aria-label="停一下，先预测">
      <LessonText className="font-medium" text={prediction.question} />
      <div className="flex flex-wrap gap-2">
        {prediction.options.map((option, index) => (
          <Button key={option} variant="outline" size="sm" aria-pressed={answer === index}
            onClick={() => onAnswer(index)}>{option}</Button>
        ))}
      </div>
      {answer !== null && <div role="status">
        <strong>{answer === prediction.answer_index ? '预测正确。' : '再对照这个例子。'}</strong>
        <LessonText text={prediction.explanation} />
      </div>}
    </section>
  )
}

export function PredictionExercise({ prediction, onAnswered }: { prediction: Prediction; onAnswered?: () => void }) {
  const [answer, setAnswer] = useState<number | null>(null)
  return <PredictionPrompt prediction={prediction} answer={answer} onAnswer={option => {
    setAnswer(option)
    onAnswered?.()
  }} />
}
