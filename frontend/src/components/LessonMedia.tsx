import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { LessonCode, LessonImage, LessonPage } from '@/lib/api'
import { cn } from '@/lib/utils'

export function AnnotatedSlide({ projectId, slide }: { projectId: string; slide: LessonImage }) {
  const [note, setNote] = useState(0)
  const [missing, setMissing] = useState(false)
  const { material_id, page } = slide.source
  const url = `/api/projects/${projectId}/materials/${material_id}/pages/${page}/image`
  return (
    <figure className="space-y-3 rounded-lg border p-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
        {slide.caption}
        {!missing && <Button asChild variant="outline" size="sm">
          <a href={url} target="_blank" rel="noreferrer">放大原图</a>
        </Button>}
      </figcaption>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {missing ? <p className="rounded-md bg-muted p-3 text-sm">当前环境缺少第 {page} 页原图。</p> : (
          <div className="relative self-start overflow-hidden rounded border">
            <img src={url} alt={slide.caption} className="block h-auto w-full" onError={() => setMissing(true)} />
            {slide.notes.map((item, index) => (
              <Button key={item.label} type="button" size="icon-sm" variant={note === index ? 'default' : 'secondary'}
                aria-label={item.label} aria-pressed={note === index}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white"
                style={{ left: `${item.x}%`, top: `${item.y}%` }}
                onClick={() => setNote(index)}>{index + 1}</Button>
            ))}
          </div>
        )}
        <ol className="space-y-2">
          {slide.notes.map((item, index) => (
            <li key={item.label} className={cn('rounded-md border p-2 text-sm', note === index && 'border-primary bg-primary/5')}>
              <Button variant="ghost" size="sm" className="h-auto whitespace-normal px-1 text-start"
                aria-pressed={note === index} onClick={() => setNote(index)}>{index + 1}. {item.label}</Button>
              <p className="px-1 leading-relaxed text-muted-foreground">{item.detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  )
}

function binarySteps(values: number[], target: number) {
  const steps: Array<{ left: number; right: number; mid: number | null; line: number; text: string }> = []
  let left = 1
  let right = values.length
  while (left <= right) {
    const mid = Math.floor((left + right) / 2)
    const value = values[mid - 1]
    if (target === value) {
      steps.push({ left, right, mid, line: 12, text: `目标等于 ${value}，返回下标 ${mid}。` })
      return steps
    }
    const smaller = target < value
    steps.push({
      left, right, mid, line: smaller ? 10 : 11,
      text: smaller ? `${target} < ${value}，将 right 改为 ${mid - 1}。` : `${target} > ${value}，将 left 改为 ${mid + 1}。`,
    })
    if (smaller) right = mid - 1
    else left = mid + 1
  }
  steps.push({ left, right, mid: null, line: 14, text: 'left > right，区间为空，返回 −1。' })
  return steps
}

const predictionLabels = {
  left: '保留左半边',
  right: '保留右半边',
  found: '返回当前下标',
  empty: '区间已空，结束',
} as const

type Prediction = keyof typeof predictionLabels

function correctPrediction(line: number): Prediction {
  if (line === 10) return 'left'
  if (line === 11) return 'right'
  if (line === 12) return 'found'
  return 'empty'
}

export function SearchTrace({ trace, onLine }: { trace: NonNullable<LessonPage['trace']>; onLine: (line: number | null) => void }) {
  const [input, setInput] = useState(String(trace.target))
  const [index, setIndex] = useState(0)
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [revealed, setRevealed] = useState(false)
  const target = Number(input)
  const steps = input.trim() && Number.isSafeInteger(target) ? binarySteps(trace.values, target) : []
  const step = steps[index]
  const action = step ? correctPrediction(step.line) : null
  const wrong = prediction !== null && prediction !== action
  const feedback = wrong && step ? (
    prediction === 'empty' ? '只要 left ≤ right，就至少还有一格没有排除。' :
    prediction === 'found' ? '只有当前位置的关键字等于目标，才能返回这个下标。' :
    action === 'empty' ? 'left 已经超过 right，区间里没有位置可供比较。' :
    action === 'found' ? '目标已等于中点。再缩小区间会把正确答案丢掉。' :
    '先比较目标与高亮格的大小，再想想有序表的哪一侧一定不可能命中。'
  ) : ''
  const resolved = revealed || (prediction !== null && !wrong)

  function goTo(next: number) {
    setIndex(next)
    setPrediction(null)
    setRevealed(false)
    onLine(null)
  }

  function predict(choice: Prediction) {
    setPrediction(choice)
    if (step && choice === action) onLine(step.line)
  }

  return (
    <section className="space-y-3 rounded-lg border p-3" aria-label="二分查找推演">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="trace-target" className="text-sm font-medium">目标值</label>
        <Input id="trace-target" type="number" value={input} className="w-24" onChange={event => {
          setInput(event.target.value)
          goTo(0)
        }} />
        <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => goTo(index - 1)}>上一步</Button>
        <Button type="button" size="sm" disabled={!resolved || index >= steps.length - 1}
          onClick={() => goTo(index + 1)}>下一步</Button>
      </div>
      {step ? <>
        <ol className="flex flex-wrap gap-1" aria-label="数组与下标">
          {trace.values.map((value, offset) => {
            const position = offset + 1
            return <li key={position} className={cn('flex min-w-10 flex-col rounded border px-1.5 py-1 text-center text-xs',
              step.mid === position ? 'border-primary bg-primary text-primary-foreground' :
              position < step.left || position > step.right ? 'bg-muted text-muted-foreground' : '')}>
              <span>{position}</span><strong>{value}</strong>
            </li>
          })}
        </ol>
        <p className="text-sm"><code>left</code> {step.left} · <code>mid</code> {step.mid ?? '—'} · <code>right</code> {step.right}</p>
        {resolved ? (
          <p role="status" className="rounded-md bg-primary/10 p-2 text-sm">
            {revealed ? '这一步的结果' : '判断正确'} · {step.text}
          </p>
        ) : <>
          <p className="text-sm font-medium">先预测程序下一步会怎么走。</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(predictionLabels) as Prediction[]).map(choice => (
              <Button key={choice} type="button" size="sm" variant="outline" aria-pressed={prediction === choice}
                onClick={() => predict(choice)}>{predictionLabels[choice]}</Button>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={() => {
              setRevealed(true)
              onLine(step.line)
            }}>查看这一步</Button>
          </div>
          {wrong && <p role="status" className="rounded-md border p-2 text-sm">{feedback}</p>}
        </>}
      </> : <p className="text-sm text-muted-foreground">输入一个整数开始推演。</p>}
    </section>
  )
}

export function AnnotatedCode({ projectId, sourceCode, activeLine, onLine }: {
  projectId: string; sourceCode: LessonCode; activeLine: number | null; onLine: (line: number) => void
}) {
  const { material_id, page } = sourceCode.source
  const url = `/api/projects/${projectId}/materials/${material_id}/pages/${page}/image`
  return (
    <figure className="space-y-3 rounded-lg border p-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
        课件源代码 · 第 {page} 页
        <Button asChild variant="outline" size="sm">
          <a href={url} target="_blank" rel="noreferrer">查看代码原页</a>
        </Button>
      </figcaption>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <pre className="overflow-x-auto rounded-md bg-muted/60 py-2 text-xs leading-6"><code>
          {sourceCode.text.split('\n').map((line, index) => (
            <span key={index} className={cn('block w-full min-w-max pr-3', activeLine === index + 1 && 'bg-primary/15')}>
              <span aria-hidden className="inline-block w-9 pr-2 text-right text-muted-foreground">{index + 1}</span>{line}
            </span>
          ))}
        </code></pre>
        <ol className="space-y-2">
          {sourceCode.notes.map(note => (
            <li key={note.line} className={cn('rounded border p-2 text-sm', activeLine === note.line && 'border-primary bg-primary/5')}>
              <Button variant="ghost" size="sm" onClick={() => onLine(note.line)}>第 {note.line} 行</Button>
              <p className="px-2 leading-relaxed text-muted-foreground">{note.detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  )
}
