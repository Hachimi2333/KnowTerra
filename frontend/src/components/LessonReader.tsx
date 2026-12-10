import { LessonText } from './LessonText'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { api, errorText, type KnowledgeNode, type LessonJob, type LessonPage, type NodeProgress, type Project } from '@/lib/api'
import { DocumentSection } from './DocumentCard'
import { AnnotatedCode, AnnotatedSlide, SearchTrace } from './LessonMedia'

type UpdateProgress = (projectId: string, nodeId: string, progress: NodeProgress) => void

type LessonTab = 'reading' | 'lab' | 'practice'

function isExperiment(block: LessonPage['blocks'][number]) {
  return block.type === 'lab' || block.type === 'binary-traversal' || block.type === 'tree-representation' || block.type === 'prediction'
}

function hasExperiment(page: LessonPage) {
  return Boolean(page.trace || page.blocks.some(isExperiment))
}

const stageLabels = { why: '从问题出发', what: '抓住概念', how: '分步推导', interact: '动手验证', warning: '易错与拓展' }

function ReadingPage({ project, page, onRelated, onSource, experiment, onOpenLab }: {
  project: Project; page: LessonPage; onRelated: (id: string) => void
  experiment?: boolean; onOpenLab?: () => void
  onSource: (materialId: string, page: number) => void
}) {
  const [activeLine, setActiveLine] = useState<number | null>(null)
  const [answeredPredictions, setAnsweredPredictions] = useState<number[]>([])
  const linkedTraversal = experiment && page.code
    ? page.blocks.find(block => block.type === 'binary-traversal' && block.code_lines)
    : undefined
  const showExperimentContext = experiment && page.stage === 'interact'
  const nextPrediction = page.stage === 'interact'
    ? page.blocks.findIndex((block, index) => block.type === 'prediction' && !answeredPredictions.includes(index))
    : -1
  const blocks = nextPrediction < 0 ? page.blocks : page.blocks.slice(0, nextPrediction + 1)
  const visibleBlocks = showExperimentContext
    ? blocks
    : blocks.filter(block => isExperiment(block) === Boolean(experiment))
  const related = project.regions.flatMap(region => region.nodes).find(node => node.id === page.next_node_id)
  return (
    <article className="space-y-5">
      {page.stage && <Badge variant="secondary">{stageLabels[page.stage]}</Badge>}
      <h3 className="text-xl font-semibold">{page.title}</h3>
      <LessonText className="text-base leading-8" text={page.introduction} />
      {(!experiment || showExperimentContext) && page.images.map((slide, index) =>
        <AnnotatedSlide key={index} projectId={project.id} slide={slide} />
      )}
      {experiment && page.trace && <SearchTrace trace={page.trace} onLine={setActiveLine} />}
      {visibleBlocks.map((block, index) => <DocumentSection key={index} block={block}
          onPredictionAnswered={showExperimentContext && block.type === 'prediction'
            ? () => setAnsweredPredictions(previous => previous.includes(index) ? previous : [...previous, index])
            : undefined}
          onLine={block === linkedTraversal ? setActiveLine : undefined}
          codeText={block === linkedTraversal ? page.code?.text : undefined} />)}
      {page.code && (!experiment || page.trace || linkedTraversal) && (
        <AnnotatedCode projectId={project.id} sourceCode={page.code} activeLine={activeLine} onLine={setActiveLine} />
      )}
      {onOpenLab && hasExperiment(page) && <Button onClick={onOpenLab}>打开本页实验</Button>}
      {page.sources && page.sources.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="课件依据">
          {page.sources.map(source => {
            const title = project.materials.find(item => item.id === source.material_id)?.filename
            return <Button key={`${source.material_id}:${source.page}`} variant="outline" size="sm"
              onClick={() => onSource(source.material_id, source.page)}>
              {title ?? '课件'} · 第 {source.page} 页
            </Button>
          })}
        </div>
      )}
      {related && <Button variant="outline" onClick={() => onRelated(related.id)}>继续探索 · {related.title}</Button>}
    </article>
  )
}

export function ExperimentGeneration({ projectId, nodeId, onReady }: {
  projectId: string; nodeId: string; onReady: (project: Project, nodeId: string) => void
}) {
  const [job, setJob] = useState<LessonJob>({ state: 'idle', error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    function fail(cause: unknown) {
      if (!controller.signal.aborted) setJob({ state: 'failed', error: errorText(cause) })
    }
    function update(next: LessonJob) {
      if (controller.signal.aborted) return
      setJob(next)
      if (next.state === 'ready' && next.project) onReady(next.project, nodeId)
      if (next.state === 'queued' || next.state === 'running') {
        timer = window.setTimeout(() => {
          void api.experimentJob(projectId, nodeId, controller.signal).then(update).catch(fail)
        }, 1500)
      }
    }
    const request = attempt > 0
      ? api.requestExperiment(projectId, nodeId, true)
      : api.experimentJob(projectId, nodeId, controller.signal)
    void request.then(update).catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [projectId, nodeId, onReady, attempt])

  if (job.state === 'ready') return null
  if (job.state === 'queued' || job.state === 'running') {
    return <p role="status" className="text-sm text-muted-foreground">
      {job.retrying ? '模型服务暂时繁忙，实验会自动重试。' : '正在生成并校验实验，可以继续阅读讲解。'}
    </p>
  }
  return <div className="space-y-2">
    {job.state === 'failed' && <Alert variant="destructive">
      <AlertDescription>{job.error || '实验暂时无法生成。'}</AlertDescription>
    </Alert>}
    <Button variant="outline" size="sm" onClick={() => {
      setJob({ state: 'queued', error: null })
      setAttempt(previous => previous + 1)
    }}>{job.state === 'failed' ? '重试可执行实验' : '生成可执行实验'}</Button>
  </div>
}

export function PracticeGeneration({ projectId, nodeId, onReady }: {
  projectId: string; nodeId: string; onReady: (count: number) => void
}) {
  const [job, setJob] = useState<LessonJob>({ state: 'queued', error: null })
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    function update(next: LessonJob) {
      if (controller.signal.aborted) return
      setJob(next)
      if (next.state === 'ready' && next.count) onReady(next.count)
      if (next.state === 'queued' || next.state === 'running') {
        timer = window.setTimeout(() => {
          void api.practiceJob(projectId, nodeId, controller.signal).then(update).catch(fail)
        }, 1500)
      }
    }
    function fail(cause: unknown) {
      if (!controller.signal.aborted) setJob({ state: 'failed', error: errorText(cause) })
    }
    void api.requestPractice(projectId, nodeId, retry > 0).then(update).catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [projectId, nodeId, retry, onReady])

  if (job.state === 'failed') {
    return <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center gap-3">
      {job.error || '测验暂时无法生成。'}
      <Button variant="outline" size="sm" onClick={() => {
        setJob({ state: 'queued', error: null })
        setRetry(attempt => attempt + 1)
      }}>重试测验</Button>
    </AlertDescription></Alert>
  }

  return <p role="status" className="text-sm text-muted-foreground">
    {job.retrying ? '模型服务暂时繁忙，测验会自动重试。' : '正在生成并复算测验。你可以继续阅读讲解。'}
  </p>
}

export function PracticeReader({ projectId, nodeId, count, onReview, onProgress, onAsk, onResult }: {
  projectId: string; nodeId: string; count: number
  onReview: (id: string, hint: string) => void; onProgress: UpdateProgress
  onAsk?: (question: string) => void
  onResult: (result: NonNullable<Awaited<ReturnType<typeof api.practice>>["result"]>) => void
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
      onResult(response.result)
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
                <LessonText id={`prompt-${index}`} className="font-medium" text={`${index + 1}. ${item.question}`} />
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
                  <LessonText text={result.explanation} />
                  {!result.correct && <>
                    {result.hint && <p className="font-medium">{result.hint}</p>}
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => onReview(result.review_page, result.hint || result.explanation)}>回到对应讲解</Button>
                      {onAsk && <Button variant="outline" size="sm" onClick={() => onAsk(
                        `这道题是：${item.question} 我选了「${item.options[result.selected_option]}」。请结合课件，从我混淆的那一步讲起。`
                      )}>请助教讲这道错题</Button>}
                    </div>
                  </>}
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

export function LessonReader({ project, node, lesson, onProgress, onSource, onRelated, onAsk, onExperimentReady }: {
  project: Project; node: KnowledgeNode; lesson: NonNullable<KnowledgeNode['lesson']>; onProgress: UpdateProgress
  onSource: (materialId: string, page: number) => void; onRelated: (id: string) => void
  onAsk?: (question: string) => void
  onExperimentReady: (project: Project, nodeId: string) => void
}) {
  const [index, setIndex] = useState(0)
  const [tab, setTab] = useState<LessonTab>('reading')
  const [labId, setLabId] = useState<string>()
  const [openedLabs, setOpenedLabs] = useState<string[]>([])
  const [practiceOpened, setPracticeOpened] = useState(false)
  const [generatedPracticeCount, setGeneratedPracticeCount] = useState(0)
  const practiceCount = lesson.practice_count || generatedPracticeCount
  const hasPractice = practiceCount > 0 || Boolean(lesson.practice_pending)
  const experimentPages = lesson.pages.filter(hasExperiment)
  const activeLab = labId ?? experimentPages[0]?.id
  const scrollPositions = useRef<Partial<Record<LessonTab, number>>>({})
  const page = lesson.pages[index]
  const heading = useRef<HTMLHeadingElement>(null)
  const interacted = useRef(false)
  const [marking, setMarking] = useState(false)
  const [markError, setMarkError] = useState('')
  const [review, setReview] = useState<Awaited<ReturnType<typeof api.lessonReview>> | null>(null)

  const showExperiment = useCallback((next: Project, nodeId: string) => {
    const updated = next.regions.flatMap(region => region.nodes).find(item => item.id === nodeId)
    const generatedPage = updated?.lesson?.pages.find(item => item.blocks.some(block => block.type === 'lab'))
    if (generatedPage) {
      setLabId(generatedPage.id)
      setOpenedLabs(previous => previous.includes(generatedPage.id) ? previous : [...previous, generatedPage.id])
    }
    onExperimentReady(next, nodeId)
  }, [onExperimentReady])

  useEffect(() => {
    let live = true
    if (lesson.practice_count) {
      void api.lessonReview(project.id, node.id).then(state => {
        if (!live || interacted.current) return
        setReview(state)
        if (state.state === 'review' && state.page) {
          const position = lesson.pages.findIndex(item => item.id === state.page)
          if (position >= 0) setIndex(position)
        }
      }).catch(() => {})
    }
    return () => { live = false }
  }, [project.id, node.id, lesson.pages, lesson.practice_count])

  async function finishReading() {
    setMarkError('')
    setMarking(true)
    try {
      const result = await api.progress(project.id, node.id, 'mark')
      onProgress(project.id, node.id, result.progress)
    } catch (cause) {
      setMarkError(errorText(cause))
    } finally {
      setMarking(false)
    }
  }

  function switchTab(next: LessonTab, reset = false, selectedLab = activeLab) {
    interacted.current = true
    const scroller = heading.current?.closest<HTMLElement>('[data-lesson-scroll]')
    if (scroller) scrollPositions.current[tab] = scroller.scrollTop
    if (next === 'practice') setPracticeOpened(true)
    if (next === 'lab' && selectedLab) pinLab(selectedLab)
    setTab(next)
    requestAnimationFrame(() => {
      if (scroller?.isConnected) scroller.scrollTop = reset ? 0 : (scrollPositions.current[next] ?? 0)
    })
  }

  function pinLab(id: string) {
    setLabId(id)
    setOpenedLabs(previous => previous.includes(id) ? previous : [...previous, id])
  }

  function goTo(next: number) {
    if (next < 0 || next >= lesson.pages.length) return
    setIndex(next)
    switchTab('reading', true)
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }

  function openLab(id: string) {
    switchTab('lab', true, id)
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }

  const status = review?.state === 'review' ? '待回学' : project.progress[node.id]?.explored ? '已探索' :
    review?.state === 'unseen' ? '未探索' : '探索中'

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-bold" tabIndex={-1} ref={heading}>{node.title}</h2>
          <Badge variant="secondary">{status}</Badge>
        </div>
      </header>
      <Tabs value={tab} onValueChange={value => switchTab(value as LessonTab)}>
        <TabsList className="terra-lesson-tabs w-full sm:w-fit" aria-label="微课内容">
          <TabsTrigger value="reading">基础讲解</TabsTrigger>
          {(experimentPages.length > 0 || node.can_generate_lab) && <TabsTrigger value="lab">交互实验</TabsTrigger>}
          {hasPractice && <TabsTrigger value="practice">测验</TabsTrigger>}
        </TabsList>

        <TabsContent value="reading" forceMount hidden={tab !== 'reading'} className="space-y-5">
          {lesson.goal && <p className="text-sm text-muted-foreground">学完能做到 · {lesson.goal}</p>}
          {lesson.pages.length > 1 && (
            <nav className="flex flex-wrap gap-2" aria-label="讲解目录">
              {lesson.pages.map((item, i) =>
                <Button key={item.id} variant={i === index ? 'secondary' : 'outline'} size="sm"
                  aria-current={i === index ? 'page' : undefined} onClick={() => goTo(i)}>{i + 1}. {item.title}</Button>
              )}
            </nav>
          )}
          {review?.state === 'review' && review.page === page.id && (
            <Alert><AlertDescription>根据上次作答 · {review.hint}</AlertDescription></Alert>
          )}
          {review?.state === 'passed' && experimentPages.length > 0 && !hasExperiment(page) && (
            <Button variant="outline" size="sm" onClick={() => openLab(experimentPages[0].id)}>
              已通过练习，直接去实验
            </Button>
          )}
          <ReadingPage key={page.id} project={project} page={page} onSource={onSource} onRelated={onRelated}
            onOpenLab={() => openLab(page.id)} />
          {!hasPractice && index === lesson.pages.length - 1 && !project.progress[node.id]?.explored && (
            <Button disabled={marking} onClick={() => void finishReading()}>标记已探索</Button>
          )}
          {markError && <Alert variant="destructive"><AlertDescription>{markError}</AlertDescription></Alert>}
          {lesson.pages.length > 1 && (
            <nav className="flex items-center justify-between gap-3 border-t pt-4" aria-label="讲解分页">
              <Button variant="outline" disabled={index === 0} onClick={() => goTo(index - 1)}>上一页</Button>
              <span className="text-sm text-muted-foreground">{index + 1} / {lesson.pages.length}</span>
              <Button variant="outline" disabled={index + 1 === lesson.pages.length} onClick={() => goTo(index + 1)}>下一页</Button>
            </nav>
          )}
        </TabsContent>

        {(experimentPages.length > 0 || node.can_generate_lab) && <TabsContent value="lab" forceMount hidden={tab !== 'lab'} className="space-y-5">
          {node.can_generate_lab && tab === 'lab' && <ExperimentGeneration projectId={project.id} nodeId={node.id}
            onReady={showExperiment} />}
          {experimentPages.length > 1 && (
            <nav className="flex flex-wrap gap-2" aria-label="实验目录">
              {experimentPages.map(item => (
                <Button key={item.id} variant={item.id === activeLab ? 'secondary' : 'outline'} size="sm"
                  aria-current={item.id === activeLab ? 'page' : undefined} onClick={() => openLab(item.id)}>
                  {item.title}
                </Button>
              ))}
            </nav>
          )}
          {experimentPages.filter(item => openedLabs.includes(item.id)).map(item => (
            <div key={item.id} hidden={item.id !== activeLab}>
              <ReadingPage project={project} page={item} experiment onSource={onSource} onRelated={onRelated} />
            </div>
          ))}
        </TabsContent>}

        {hasPractice && <TabsContent value="practice" forceMount hidden={tab !== 'practice'}>
          {practiceOpened && practiceCount === 0 && <PracticeGeneration projectId={project.id} nodeId={node.id}
            onReady={setGeneratedPracticeCount} />}
          {practiceOpened && practiceCount > 0 && <PracticeReader projectId={project.id} nodeId={node.id} count={practiceCount} onProgress={onProgress}
            onAsk={onAsk} onResult={results => {
              const wrong = results.find(result => !result.correct)
              setReview(wrong ? { state: 'review', page: wrong.review_page, hint: wrong.hint || wrong.explanation } :
                { state: 'passed', page: null, hint: null })
            }} onReview={(id, hint) => {
              setReview({ state: 'review', page: id, hint })
              goTo(lesson.pages.findIndex(item => item.id === id))
            }} />}
        </TabsContent>}
      </Tabs>
    </div>
  )
}
