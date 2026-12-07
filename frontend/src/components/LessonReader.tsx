import { useEffect, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { api, errorText, type KnowledgeNode, type LessonPage, type NodeProgress, type Project } from '@/lib/api'
import { DocumentSection } from './DocumentCard'
import { AnnotatedCode, AnnotatedSlide, SearchTrace } from './LessonMedia'

type UpdateProgress = (projectId: string, nodeId: string, progress: NodeProgress) => void

function ReadingPage({ projectId, page }: { projectId: string; page: LessonPage }) {
  const [activeLine, setActiveLine] = useState<number | null>(null)
  return (
    <article className="space-y-5">
      <h3 className="text-xl font-semibold">{page.title}</h3>
      <p className="text-base leading-8">{page.introduction}</p>
      {page.trace && <SearchTrace trace={page.trace} onLine={setActiveLine} />}
      {page.images.map((slide, index) =>
        <AnnotatedSlide key={index} projectId={projectId} slide={slide} />
      )}
      {page.code && <AnnotatedCode projectId={projectId} sourceCode={page.code} activeLine={activeLine} onLine={setActiveLine} />}
      {page.blocks.map((block, index) => <DocumentSection key={index} block={block} />)}
      {page.takeaway && <Card className="border-primary/25 bg-primary/5 py-4">
        <CardContent className="space-y-2">
          <h4 className="font-semibold">试过以后记住这条规则</h4>
          <p className="text-sm leading-relaxed">{page.takeaway}</p>
        </CardContent>
      </Card>}
    </article>
  )
}

function PracticeReader({ projectId, nodeId, count, onReview, onProgress }: {
  projectId: string; nodeId: string; count: number
  onReview: (id: string) => void; onProgress: UpdateProgress
}) {
  const [set, setSet] = useState(0)
  const [data, setData] = useState<Awaited<ReturnType<typeof api.practice>> | null>(null)
  const [choices, setChoices] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitPending = useRef(false)

  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    api.practice(projectId, nodeId, set).then(next => {
      if (!active) return
      setData(next)
      setChoices(next.result?.map(item => item.selected_option) ?? next.questions.map(() => -1))
    }).catch(cause => { if (active) setError(errorText(cause)) })
    return () => { active = false }
  }, [projectId, nodeId, set])

  async function submit() {
    if (!data || submitPending.current) return
    submitPending.current = true
    setBusy(true)
    setError('')
    try {
      const response = await api.submitPractice(projectId, nodeId, set, choices)
      setData({ ...data, result: response.result })
      onProgress(projectId, nodeId, response.progress)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      submitPending.current = false
      setBusy(false)
    }
  }

  return (
    <section aria-label="独立测验" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-semibold">测验 · 第 {set + 1} 组</h3>
        {set > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => setSet(set - 1)}>上一组</Button>}
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!data && !error && <p role="status" className="text-sm text-muted-foreground">正在载入题目…</p>}
      {data && <>
        {data.questions.map((item, index) => {
          const result = data.result?.[index]
          return (
            <Card key={item.question} className="py-4">
              <CardContent className="space-y-3">
                <p id={`prompt-${index}`} className="font-medium">{index + 1}. {item.question}</p>
                <RadioGroup aria-labelledby={`prompt-${index}`} disabled={busy || Boolean(data.result)}
                  value={choices[index] >= 0 ? String(choices[index]) : ''}
                  onValueChange={value => setChoices(previous => previous.map((choice, i) => i === index ? Number(value) : choice))}>
                  {item.options.map((option, optionIndex) => (
                    <div key={option} className="flex items-center gap-2">
                      <RadioGroupItem value={String(optionIndex)} id={`practice-${index}-${optionIndex}`} />
                      <Label htmlFor={`practice-${index}-${optionIndex}`}>{option}</Label>
                    </div>
                  ))}
                </RadioGroup>
                {result && <div className="space-y-2 rounded-md bg-muted/60 p-3 text-sm">
                  <p><strong>{result.correct ? '答对了' : '答错了'}</strong> · 正确答案为「{item.options[result.answer_index]}」</p>
                  {result.diagnosis && <p className="font-medium">{result.diagnosis}</p>}
                  <p>{result.explanation}</p>
                  {!result.correct && <Button variant="outline" size="sm" onClick={() => onReview(result.review_page)}>回到对应讲解</Button>}
                </div>}
              </CardContent>
            </Card>
          )
        })}
        {!data.result ? <Button disabled={busy || choices.some(choice => choice < 0)} onClick={() => void submit()}>提交这组测验</Button> : (
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className="text-sm font-medium">答对 {data.result.filter(item => item.correct).length}/{data.questions.length} 题</p>
            {set + 1 < count && <Button onClick={() => setSet(set + 1)}>再来几道</Button>}
            <Button variant="outline" onClick={() => {
              setChoices(data.questions.map(() => -1))
              setData({ ...data, result: null })
            }}>重做本组</Button>
          </div>
        )}
      </>}
    </section>
  )
}

export function LessonReader({ project, node, lesson, onProgress }: {
  project: Project; node: KnowledgeNode; lesson: NonNullable<KnowledgeNode['lesson']>; onProgress: UpdateProgress
}) {
  const [index, setIndex] = useState(0)
  const [practice, setPractice] = useState(false)
  const page = lesson.pages[index]
  const heading = useRef<HTMLHeadingElement>(null)

  function goTo(next: number) {
    setIndex(next)
    setPractice(false)
    requestAnimationFrame(() => heading.current?.focus())
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold" tabIndex={-1} ref={heading}>{node.title}</h2>
        {practice ? <Button variant="outline" onClick={() => goTo(index)}>返回讲解</Button> :
          lesson.practice_count > 0 && <Button onClick={() => {
            setPractice(true)
            requestAnimationFrame(() => heading.current?.focus())
          }}>开始测验</Button>}
      </header>
      {practice ? (
        <PracticeReader projectId={project.id} nodeId={node.id} count={lesson.practice_count} onProgress={onProgress}
          onReview={id => goTo(lesson.pages.findIndex(item => item.id === id))} />
      ) : <>
        {lesson.pages.length > 1 && (
          <nav className="flex flex-wrap gap-2" aria-label="讲解目录">
            {lesson.pages.map((item, i) =>
              <Button key={item.id} variant={i === index ? 'secondary' : 'outline'} size="sm"
                aria-current={i === index ? 'page' : undefined} onClick={() => goTo(i)}>{i + 1}. {item.title}</Button>
            )}
          </nav>
        )}
        <ReadingPage key={page.id} projectId={project.id} page={page} />
        {lesson.pages.length > 1 && (
          <nav className="flex items-center justify-between gap-3 border-t pt-4" aria-label="讲解分页">
            <Button variant="outline" disabled={index === 0} onClick={() => goTo(index - 1)}>上一页</Button>
            <span className="text-sm text-muted-foreground">{index + 1} / {lesson.pages.length}</span>
            <Button variant="outline" disabled={index + 1 === lesson.pages.length} onClick={() => goTo(index + 1)}>下一页</Button>
          </nav>
        )}
      </>}
    </div>
  )
}
