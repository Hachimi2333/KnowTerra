import {
  AlertCircle, ArrowRight, ArrowRightLeft, CheckCircle2, CircleHelp,
  Flag, Lightbulb, ListOrdered, LoaderCircle, Scale, Sigma,
  type LucideIcon,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  api, errorText, sourceLabel,
  type KnowledgeNode, type Lesson, type LessonJob, type LessonPage,
  type LessonPageKind, type NodeProgress, type Project, type SourceRef,
} from '@/lib/api'
import { cn } from '@/lib/utils'
import { DocumentSection } from './DocumentCard'
import { AnnotatedCode, AnnotatedSlide, SearchTrace } from './LessonMedia'
import { LessonText } from './LessonText'

type UpdateProgress = (projectId: string, nodeId: string, progress: NodeProgress) => void
type LessonTab = 'reading' | 'lab' | 'practice'

export const LESSON_KIND_META: Record<LessonPageKind, {
  label: string
  shortTag: string
  icon: LucideIcon
  badgeClass: string
}> = {
  hook: {
    label: '悬念互动',
    shortTag: '悬念',
    icon: CircleHelp,
    badgeClass: 'border-amber-500/35 bg-amber-500/12 text-amber-900 dark:text-amber-100',
  },
  intuition: {
    label: '直觉画面',
    shortTag: '直觉',
    icon: Lightbulb,
    badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-900 dark:text-emerald-100',
  },
  formal: {
    label: '定义与条件',
    shortTag: '定义',
    icon: Sigma,
    badgeClass: 'border-violet-500/35 bg-violet-500/12 text-violet-900 dark:text-violet-100',
  },
  demo: {
    label: '分步演示',
    shortTag: '演示',
    icon: ListOrdered,
    badgeClass: 'border-sky-500/35 bg-sky-500/12 text-sky-900 dark:text-sky-100',
  },
  counter: {
    label: '正误对比',
    shortTag: '辨析',
    icon: Scale,
    badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-900 dark:text-rose-100',
  },
  transfer: {
    label: '场景迁移',
    shortTag: '迁移',
    icon: ArrowRightLeft,
    badgeClass: 'border-teal-500/35 bg-teal-500/12 text-teal-900 dark:text-teal-100',
  },
  close: {
    label: '收束衔接',
    shortTag: '收束',
    icon: Flag,
    badgeClass: 'border-primary/35 bg-primary/10 text-foreground',
  },
}

export function resolvePageKind(page: Pick<LessonPage, 'kind' | 'stage'>): LessonPageKind | null {
  if (page.kind) return page.kind
  switch (page.stage) {
    case 'why':
      return 'hook'
    case 'what':
      return 'formal'
    case 'how':
    case 'interact':
      return 'demo'
    case 'warning':
      return 'counter'
    default:
      return null
  }
}

export function lessonPhaseLabel(job: Pick<LessonJob, 'state' | 'phase' | 'retrying'>): string {
  if (job.retrying) return '模型服务繁忙，正在自动重试'
  if (job.state === 'queued') return '排队等待生成'
  switch (job.phase) {
    case 'sources':
      return '准备课件出处'
    case 'evidence':
      return '提取课件证据'
    case 'composition':
      return '撰写微课页面'
    case 'saving':
      return '校验并保存微课'
    default:
      return '正在生成微课'
  }
}

function isExperiment(block: LessonPage['blocks'][number]) {
  return block.type === 'lab' || block.type === 'binary-traversal' || block.type === 'tree-representation' || block.type === 'prediction'
}

function hasExperiment(page: LessonPage) {
  return Boolean(page.trace || page.blocks.some(isExperiment))
}

export function LessonPartialAlert({ className }: { className?: string }) {
  return (
    <Alert className={cn('border-amber-500/40 bg-amber-500/10 py-2.5 text-foreground', className)}>
      <AlertCircle className="size-4 text-amber-600 dark:text-amber-400" />
      <AlertDescription className="text-xs sm:text-sm">本节部分内容待完善</AlertDescription>
    </Alert>
  )
}

export function LessonPageBadges({ page }: { page: Pick<LessonPage, 'kind' | 'stage' | 'degraded' | 'placeholder'> }) {
  const kind = resolvePageKind(page)
  const meta = kind ? LESSON_KIND_META[kind] : null
  const Icon = meta?.icon

  if (!meta && !page.degraded && !page.placeholder) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {meta && Icon && (
        <Badge variant="secondary" className={cn('gap-1 border font-medium', meta.badgeClass)}>
          <Icon className="size-3" />
          {meta.label}
        </Badge>
      )}
      {page.degraded && !page.placeholder && (
        <Badge variant="outline" className="border-amber-500/45 text-amber-700 dark:text-amber-300">
          已简化
        </Badge>
      )}
      {page.placeholder && (
        <Badge variant="outline" className="border-destructive/45 text-destructive">
          暂不可用
        </Badge>
      )}
    </div>
  )
}

export function LessonPreviewProgress({
  job,
  previewCount,
  elapsedSec,
  className,
}: {
  job: LessonJob
  previewCount: number
  elapsedSec?: number
  className?: string
}) {
  const ready = job.ready_pages ?? previewCount
  const total = job.total_pages ?? 0
  const percent = total > 0 ? Math.min(100, Math.round((ready / total) * 100)) : undefined

  return (
    <div className={cn('space-y-1.5 border-t bg-muted/25 px-4 py-2.5', className)} role="status" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary" />
          <span>{lessonPhaseLabel(job)}</span>
          {typeof elapsedSec === 'number' && elapsedSec > 0 && (
            <span className="font-mono tabular-nums">· {elapsedSec}s</span>
          )}
        </span>
        <span className="font-mono font-medium tabular-nums text-foreground/80">
          {total > 0 ? `已就绪 ${ready} / ${total} 页` : `已就绪 ${previewCount} 页`}
        </span>
      </div>
      {percent !== undefined && (
        <Progress value={percent} aria-label="微课页面生成进度" className="h-1.5" />
      )}
    </div>
  )
}

function PageSourceButtons({
  project,
  sources,
  onSource,
}: {
  project: Project
  sources: SourceRef[]
  onSource: (materialId: string, page: number) => void
}) {
  if (!sources.length) return null
  const singleMaterial = project.materials.length <= 1
  return (
    <div className="flex flex-wrap gap-2" aria-label="课件依据">
      {sources.map((source, index) => {
        const material = project.materials.find(item => item.id === source.material_id)
        const label = material ? sourceLabel(material.format, source.page) : `第 ${source.page} 页`
        return (
          <Button
            key={`${source.material_id}:${source.page}:${index}`}
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() => onSource(source.material_id, source.page)}
          >
            {singleMaterial || !material ? label : `${material.filename} · ${label}`}
          </Button>
        )
      })}
    </div>
  )
}

export interface LessonPageBodyProps {
  project: Project
  page: LessonPage
  experiment?: boolean
  legacyReadingSplit?: boolean
  hideHeader?: boolean
  hideSources?: boolean
  reviewHint?: string | null
  canGenerateLab?: boolean
  nodeId?: string
  onSource: (materialId: string, page: number) => void
  onRelated: (nodeId: string) => void
  onOpenLab?: () => void
  onNextPage?: () => void
  onReturnOverview?: () => void
  onExperimentReady?: (project: Project, nodeId: string) => void
}

export function LessonPageBody({
  project,
  page,
  experiment = false,
  legacyReadingSplit = false,
  hideHeader = false,
  hideSources = false,
  reviewHint,
  canGenerateLab = false,
  nodeId,
  onSource,
  onRelated,
  onOpenLab,
  onNextPage,
  onReturnOverview,
  onExperimentReady,
}: LessonPageBodyProps) {
  const [activeLine, setActiveLine] = useState<number | null>(null)
  const [answeredPredictions, setAnsweredPredictions] = useState<number[]>([])
  const effectiveKind = resolvePageKind(page)
  const related = project.regions.flatMap(region => region.nodes).find(node => node.id === page.next_node_id)

  useEffect(() => {
    setActiveLine(null)
    setAnsweredPredictions([])
  }, [page.id])

  if (page.placeholder) {
    return (
      <div className="space-y-4">
        {!hideHeader && (
          <div className="space-y-2">
            <LessonPageBadges page={page} />
            <h3 className="text-lg sm:text-xl font-semibold">{page.title}</h3>
          </div>
        )}
        <Card className="border-dashed bg-muted/30 py-4 shadow-none">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="size-4 shrink-0 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">该页暂不可用</span>
            </div>
            {onNextPage ? (
              <Button type="button" size="sm" className="gap-1" onClick={onNextPage}>
                跳到下一页
                <ArrowRight className="size-3.5" />
              </Button>
            ) : onReturnOverview ? (
              <Button type="button" variant="outline" size="sm" onClick={onReturnOverview}>
                回到地图
              </Button>
            ) : null}
          </CardContent>
        </Card>
        {!hideSources && page.sources && page.sources.length > 0 && (
          <PageSourceButtons project={project} sources={page.sources} onSource={onSource} />
        )}
      </div>
    )
  }

  const showExperimentContext = experiment && page.stage === 'interact'
  const nextPrediction = legacyReadingSplit && page.stage === 'interact'
    ? page.blocks.findIndex((block, index) => block.type === 'prediction' && !answeredPredictions.includes(index))
    : -1
  const slicedBlocks = nextPrediction < 0 ? page.blocks : page.blocks.slice(0, nextPrediction + 1)
  const visibleBlocks = !legacyReadingSplit || showExperimentContext
    ? slicedBlocks
    : slicedBlocks.filter(block => {
      if (effectiveKind === 'hook' && block.type === 'prediction') return true
      return isExperiment(block) === Boolean(experiment)
    })

  const linkedTraversal = page.code
    ? visibleBlocks.find(block => block.type === 'binary-traversal' && block.code_lines)
    : undefined

  return (
    <div className="space-y-4">
      {!hideHeader && (
        <div className="space-y-2">
          <LessonPageBadges page={page} />
          <h3 className="text-lg sm:text-xl font-semibold">{page.title}</h3>
        </div>
      )}

      {reviewHint && (
        <Alert className="border-primary/35 bg-primary/5 py-2.5">
          <AlertDescription className="text-xs sm:text-sm">错题回看 · {reviewHint}</AlertDescription>
        </Alert>
      )}

      {page.claim && (
        <div className="rounded-md border-l-4 border-primary bg-primary/5 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold tracking-wide text-primary">本页判断</div>
          <p className="mt-0.5 text-sm font-medium leading-relaxed text-foreground">{page.claim}</p>
        </div>
      )}

      {effectiveKind === 'intuition' ? (
        <div className="rounded-lg border border-dashed bg-muted/25 px-4 py-3">
          <LessonText className="text-sm sm:text-[15px] leading-7 text-foreground/90" text={page.introduction} />
        </div>
      ) : (
        <LessonText className="text-sm sm:text-[15px] leading-7 text-foreground/90" text={page.introduction} />
      )}

      {(!legacyReadingSplit || !experiment || showExperimentContext) && page.images.map((slide, index) => (
        <AnnotatedSlide key={index} projectId={project.id} slide={slide} />
      ))}

      {page.trace && (!legacyReadingSplit || experiment) && (
        <SearchTrace trace={page.trace} onLine={setActiveLine} />
      )}

      {visibleBlocks.map((block, index) => {
        const section = (
          <DocumentSection
            block={block}
            onPredictionAnswered={showExperimentContext && block.type === 'prediction'
              ? () => setAnsweredPredictions(previous => previous.includes(index) ? previous : [...previous, index])
              : undefined}
            onLine={block === linkedTraversal ? setActiveLine : undefined}
            codeText={block === linkedTraversal ? page.code?.text : undefined}
          />
        )

        if (effectiveKind === 'hook' && block.type === 'prediction') {
          return (
            <div key={index} className="rounded-lg border border-primary/30 bg-primary/5 p-3.5">
              {section}
            </div>
          )
        }
        if (effectiveKind === 'formal') {
          return (
            <Fragment key={index}>
              {index > 0 && <Separator />}
              {section}
            </Fragment>
          )
        }
        if (effectiveKind === 'counter' && block.type !== 'diagram') {
          return (
            <div key={index} className="border-l-2 border-rose-500/45 pl-3.5">
              {section}
            </div>
          )
        }
        if (effectiveKind === 'transfer' && (block.type === 'text' || block.type === 'steps')) {
          return (
            <div key={index} className="rounded-lg border bg-muted/20 p-3.5">
              {section}
            </div>
          )
        }
        return <Fragment key={index}>{section}</Fragment>
      })}

      {page.code && (!legacyReadingSplit || !experiment || page.trace || linkedTraversal) && (
        <AnnotatedCode projectId={project.id} sourceCode={page.code} activeLine={activeLine} onLine={setActiveLine} />
      )}

      {canGenerateLab && nodeId && page.stage === 'interact' && onExperimentReady && (
        <ExperimentGeneration projectId={project.id} nodeId={nodeId} onReady={onExperimentReady} />
      )}

      {onOpenLab && legacyReadingSplit && hasExperiment(page) && (
        <Button type="button" onClick={onOpenLab}>打开本页实验</Button>
      )}

      {effectiveKind === 'close' ? (
        related ? (
          <Card className="bg-muted/30 py-3.5 shadow-none">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-[11px] font-medium text-muted-foreground">下一节</div>
                <div className="truncate text-sm font-semibold text-foreground">{related.title}</div>
                {related.summary && (
                  <p className="line-clamp-1 text-xs text-muted-foreground">{related.summary}</p>
                )}
              </div>
              <Button type="button" size="sm" className="gap-1.5" onClick={() => onRelated(related.id)}>
                <span>继续探索</span>
                <ArrowRight className="size-3.5" />
              </Button>
            </CardContent>
          </Card>
        ) : onReturnOverview ? (
          <Card className="bg-muted/30 py-3.5 shadow-none">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
              <span className="text-sm font-medium text-foreground">本节内容已收束</span>
              <Button type="button" variant="outline" size="sm" onClick={onReturnOverview}>
                回到地图
              </Button>
            </CardContent>
          </Card>
        ) : null
      ) : (
        related && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => onRelated(related.id)}>
            <span>继续探索 · {related.title}</span>
            <ArrowRight className="size-3.5" />
          </Button>
        )
      )}

      {!hideSources && page.sources && page.sources.length > 0 && (
        <PageSourceButtons project={project} sources={page.sources} onSource={onSource} />
      )}
    </div>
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
      <span>{job.error || '测验暂时无法生成。'}</span>
      <Button variant="outline" size="sm" onClick={() => {
        setJob({ state: 'queued', error: null })
        setRetry(attempt => attempt + 1)
      }}>重试测验</Button>
    </AlertDescription></Alert>
  }

  return (
    <div className="flex items-center gap-2 rounded-md border border-dashed bg-muted/35 px-3 py-2.5 text-sm text-muted-foreground" role="status">
      <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" />
      <span>{job.retrying ? '练习题生成中（模型繁忙，正在自动重试）' : '练习题生成中'}</span>
    </div>
  )
}

export function PracticeReader({
  projectId,
  nodeId,
  count,
  practicePending = false,
  pageTitles,
  onReview,
  onProgress,
  onAsk,
  onResult,
}: {
  projectId: string
  nodeId: string
  count: number
  practicePending?: boolean
  pageTitles?: Record<string, string>
  onReview: (id: string, hint: string) => void
  onProgress: UpdateProgress
  onAsk?: (question: string) => void
  onResult: (result: NonNullable<Awaited<ReturnType<typeof api.practice>>['result']>) => void
}) {
  const [set, setSet] = useState(0)
  const [data, setData] = useState<Awaited<ReturnType<typeof api.practice>> | null>(null)
  const [choices, setChoices] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitPending = useRef(false)

  useEffect(() => {
    setSet(0)
  }, [projectId, nodeId])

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
        <h3 className="text-lg sm:text-xl font-semibold">测验 · 第 {set + 1} 组</h3>
        {set > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => setSet(set - 1)}>上一组</Button>}
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!data && !error && <p role="status" className="text-sm text-muted-foreground">正在载入题目…</p>}
      {data && data.questions.length === 0 && practicePending && (
        <div className="flex items-center gap-2 rounded-md border border-dashed bg-muted/35 px-3 py-2.5 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" />
          <span>练习题生成中</span>
        </div>
      )}
      {data && data.questions.length > 0 && <>
        {data.questions.map((item, index) => {
          const result = data.result?.[index]
          const reviewTitle = pageTitles?.[item.review_page] || (result ? pageTitles?.[result.review_page] : undefined)
          return (
            <Card key={`${set}-${index}`} className="py-4">
              <CardContent className="space-y-3">
                <LessonText id={`prompt-${nodeId}-${set}-${index}`} className="font-medium" text={`${index + 1}. ${item.question}`} />
                <RadioGroup
                  aria-labelledby={`prompt-${nodeId}-${set}-${index}`}
                  disabled={busy || Boolean(data.result)}
                  value={choices[index] >= 0 ? String(choices[index]) : ''}
                  onValueChange={value => setChoices(previous => previous.map((choice, i) => i === index ? Number(value) : choice))}
                  className="gap-2"
                >
                  {item.options.map((option, optionIndex) => {
                    const optionId = `practice-${nodeId}-${set}-${index}-${optionIndex}`
                    const isAnswer = Boolean(result && optionIndex === result.answer_index)
                    const isWrongPick = Boolean(result && !result.correct && optionIndex === result.selected_option)
                    return (
                      <Label
                        key={optionIndex}
                        htmlFor={optionId}
                        className={cn(
                          'flex items-center gap-2.5 rounded-md border px-3 py-2 text-sm font-normal transition-colors',
                          !(busy || data.result) && 'cursor-pointer hover:bg-accent/50',
                          choices[index] === optionIndex && !result && 'border-primary bg-accent/50',
                          isAnswer && 'border-primary bg-primary/8',
                          isWrongPick && 'border-destructive/60 bg-destructive/8',
                        )}
                      >
                        <RadioGroupItem value={String(optionIndex)} id={optionId} />
                        <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
                          {String.fromCharCode(65 + optionIndex)}
                        </Badge>
                        <span className="flex-1 leading-snug">{option}</span>
                        {isAnswer && (
                          <Badge variant="secondary" className="shrink-0 text-[10px]">正确答案</Badge>
                        )}
                        {isWrongPick && (
                          <Badge variant="destructive" className="shrink-0 text-[10px]">你的选择</Badge>
                        )}
                      </Label>
                    )
                  })}
                </RadioGroup>
                {result && (
                  <div className="space-y-2.5 rounded-md border bg-muted/45 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={result.correct ? 'default' : 'destructive'}>
                        {result.correct ? '答对了' : '答错了'}
                      </Badge>
                      <span className="text-xs sm:text-sm font-medium">
                        正确答案：{String.fromCharCode(65 + result.answer_index)}. 「{item.options[result.answer_index]}」
                      </span>
                    </div>
                    <LessonText className="text-sm leading-relaxed text-foreground/90" text={result.explanation} />
                    {result.hint && (
                      <div className={cn(
                        'rounded border px-2.5 py-2 text-xs leading-relaxed',
                        result.correct
                          ? 'border-border bg-background/70 text-foreground'
                          : 'border-amber-500/40 bg-amber-500/10 font-medium text-foreground',
                      )}>
                        {result.correct ? result.hint : `错因提示：${result.hint}`}
                      </div>
                    )}
                    {!result.correct && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onReview(result.review_page, result.hint || result.explanation)}
                        >
                          {reviewTitle ? `回到对应讲解页 · ${reviewTitle}` : '回到对应讲解页'}
                        </Button>
                        {onAsk && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onAsk(
                              `这道题是：${item.question} 我选了「${item.options[result.selected_option]}」。请结合课件，从我混淆的那一步讲起。`,
                            )}
                          >
                            请助教讲这道错题
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
        {!data.result ? (
          <Button disabled={busy || choices.some(choice => choice < 0)} onClick={() => void submit()}>
            提交这组测验
          </Button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className="text-sm font-medium">
              答对 {data.result.filter(item => item.correct).length}/{data.questions.length} 题
            </p>
            {set + 1 < count && <Button onClick={() => setSet(set + 1)}>再来几道</Button>}
            <Button variant="outline" onClick={() => {
              setChoices(data.questions.map(() => -1))
              setData({ ...data, result: null })
            }}>
              重做本组
            </Button>
          </div>
        )}
      </>}
    </section>
  )
}

export function LessonReader({
  project,
  node,
  lesson,
  onProgress,
  onSource,
  onRelated,
  onAsk,
  onExperimentReady,
  onReturnOverview,
}: {
  project: Project
  node: KnowledgeNode
  lesson: Lesson
  onProgress: UpdateProgress
  onSource: (materialId: string, page: number) => void
  onRelated: (id: string) => void
  onAsk?: (question: string) => void
  onExperimentReady: (project: Project, nodeId: string) => void
  onReturnOverview?: () => void
}) {
  const [index, setIndex] = useState(0)
  const [tab, setTab] = useState<LessonTab>('reading')
  const [labId, setLabId] = useState<string>()
  const [openedLabs, setOpenedLabs] = useState<string[]>([])
  const [practiceOpened, setPracticeOpened] = useState(false)
  const [generatedPracticeCount, setGeneratedPracticeCount] = useState(0)
  const practiceCount = lesson.practice_count || generatedPracticeCount
  const hasPractice = practiceCount > 0 || Boolean(lesson.practice_pending)
  const legacyMode = lesson.pages.every(item => !item.kind)
  const experimentPages = legacyMode
    ? lesson.pages.filter(hasExperiment)
    : lesson.pages.filter(item => item.blocks.some(block => block.type === 'lab'))
  const activeLab = labId ?? experimentPages[0]?.id
  const scrollPositions = useRef<Partial<Record<LessonTab, number>>>({})
  const safeIndex = Math.min(index, Math.max(0, lesson.pages.length - 1))
  const page = lesson.pages[safeIndex]
  const heading = useRef<HTMLHeadingElement>(null)
  const interacted = useRef(false)
  const [marking, setMarking] = useState(false)
  const [markError, setMarkError] = useState('')
  const [review, setReview] = useState<Awaited<ReturnType<typeof api.lessonReview>> | null>(null)

  const pageTitles = useMemo(
    () => Object.fromEntries(lesson.pages.map(item => [item.id, item.title])),
    [lesson.pages],
  )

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
      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold" tabIndex={-1} ref={heading}>{node.title}</h2>
            <Badge variant="secondary">{status}</Badge>
          </div>
          {onReturnOverview && (
            <Button type="button" variant="outline" size="sm" onClick={onReturnOverview}>
              回到地图
            </Button>
          )}
        </div>
        {lesson.goal && <p className="text-sm text-muted-foreground">{lesson.goal}</p>}
      </header>

      {lesson.status === 'partial' && <LessonPartialAlert />}

      <Tabs value={tab} onValueChange={value => switchTab(value as LessonTab)}>
        <TabsList className="terra-lesson-tabs w-full sm:w-fit" aria-label="微课内容">
          <TabsTrigger value="reading">基础讲解</TabsTrigger>
          {(experimentPages.length > 0 || node.can_generate_lab) && <TabsTrigger value="lab">交互实验</TabsTrigger>}
          {hasPractice && <TabsTrigger value="practice">测验</TabsTrigger>}
        </TabsList>

        <TabsContent value="reading" forceMount hidden={tab !== 'reading'} className="space-y-5">
          {lesson.pages.length > 1 && (
            <nav className="flex flex-wrap gap-2" aria-label="讲解目录">
              {lesson.pages.map((item, i) => {
                const kind = resolvePageKind(item)
                const shortTag = kind ? LESSON_KIND_META[kind].shortTag : null
                return (
                  <Button
                    key={item.id}
                    variant={i === safeIndex ? 'secondary' : 'outline'}
                    size="sm"
                    aria-current={i === safeIndex ? 'page' : undefined}
                    onClick={() => goTo(i)}
                  >
                    {i + 1}. {shortTag ? `[${shortTag}] ` : ''}{item.title}
                  </Button>
                )
              })}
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

          <article className="space-y-5">
            <LessonPageBody
              key={page.id}
              project={project}
              page={page}
              legacyReadingSplit={legacyMode}
              canGenerateLab={!legacyMode && Boolean(node.can_generate_lab)}
              nodeId={node.id}
              onSource={onSource}
              onRelated={onRelated}
              onOpenLab={legacyMode ? () => openLab(page.id) : undefined}
              onNextPage={safeIndex + 1 < lesson.pages.length ? () => goTo(safeIndex + 1) : undefined}
              onReturnOverview={onReturnOverview}
              onExperimentReady={showExperiment}
            />
          </article>

          {!hasPractice && safeIndex === lesson.pages.length - 1 && !project.progress[node.id]?.explored && (
            <Button disabled={marking} onClick={() => void finishReading()}>
              <CheckCircle2 className="size-4" />
              标记已探索
            </Button>
          )}
          {markError && <Alert variant="destructive"><AlertDescription>{markError}</AlertDescription></Alert>}

          {lesson.pages.length > 1 && (
            <nav className="flex items-center justify-between gap-3 border-t pt-4" aria-label="讲解分页">
              <Button variant="outline" disabled={safeIndex === 0} onClick={() => goTo(safeIndex - 1)}>上一页</Button>
              <span className="text-sm text-muted-foreground">{safeIndex + 1} / {lesson.pages.length}</span>
              <Button variant="outline" disabled={safeIndex + 1 === lesson.pages.length} onClick={() => goTo(safeIndex + 1)}>下一页</Button>
            </nav>
          )}
        </TabsContent>

        {(experimentPages.length > 0 || node.can_generate_lab) && (
          <TabsContent value="lab" forceMount hidden={tab !== 'lab'} className="space-y-5">
            {node.can_generate_lab && tab === 'lab' && (
              <ExperimentGeneration projectId={project.id} nodeId={node.id} onReady={showExperiment} />
            )}
            {experimentPages.length > 1 && (
              <nav className="flex flex-wrap gap-2" aria-label="实验目录">
                {experimentPages.map(item => (
                  <Button
                    key={item.id}
                    variant={item.id === activeLab ? 'secondary' : 'outline'}
                    size="sm"
                    aria-current={item.id === activeLab ? 'page' : undefined}
                    onClick={() => openLab(item.id)}
                  >
                    {item.title}
                  </Button>
                ))}
              </nav>
            )}
            {experimentPages.filter(item => openedLabs.includes(item.id)).map(item => (
              <div key={item.id} hidden={item.id !== activeLab}>
                <LessonPageBody
                  project={project}
                  page={item}
                  experiment
                  legacyReadingSplit={legacyMode}
                  onSource={onSource}
                  onRelated={onRelated}
                />
              </div>
            ))}
          </TabsContent>
        )}

        {hasPractice && (
          <TabsContent value="practice" forceMount hidden={tab !== 'practice'}>
            {practiceOpened && practiceCount === 0 && (
              <PracticeGeneration projectId={project.id} nodeId={node.id} onReady={setGeneratedPracticeCount} />
            )}
            {practiceOpened && practiceCount > 0 && (
              <PracticeReader
                projectId={project.id}
                nodeId={node.id}
                count={practiceCount}
                practicePending={Boolean(lesson.practice_pending)}
                pageTitles={pageTitles}
                onProgress={onProgress}
                onAsk={onAsk}
                onResult={results => {
                  const wrong = results.find(result => !result.correct)
                  setReview(wrong ? { state: 'review', page: wrong.review_page, hint: wrong.hint || wrong.explanation } :
                    { state: 'passed', page: null, hint: null })
                }}
                onReview={(id, hint) => {
                  setReview({ state: 'review', page: id, hint })
                  goTo(lesson.pages.findIndex(item => item.id === id))
                }}
              />
            )}
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
