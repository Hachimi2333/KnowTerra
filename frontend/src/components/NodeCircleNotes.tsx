import {
  AlertCircle, ArrowLeft, BookOpen, CheckCircle2, ChevronLeft, ChevronRight,
  CircleHelp, FileText, FlaskConical, GitBranch, ListOrdered, LoaderCircle, MessageSquare, Sigma,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import {
  api, errorText, sourceLabel,
  type Block, type KnowledgeNode, type LabBlock, type LessonJob, type LessonPage,
  type LessonPageKind, type NodeProgress, type Project,
} from '@/lib/api'
import { cn } from '@/lib/utils'
import { DocumentSection } from './DocumentCard'
import {
  LESSON_KIND_META, LessonPageBadges, LessonPageBody, LessonPartialAlert,
  LessonPreviewProgress, PracticeGeneration, PracticeReader, lessonPhaseLabel, resolvePageKind,
} from './LessonReader'
import { LessonText } from './LessonText'
import { BuiltInLab, builtInLabs } from './labs/BuiltInLab'

export type StickyNoteCategory = 'reading' | 'formula' | 'steps' | 'diagram' | 'lab' | 'quiz'

export interface NodeStickyNote {
  id: string
  category: StickyNoteCategory
  kind?: LessonPageKind | null
  tag: string
  title: string
  preview: string
  done?: boolean
  degraded?: boolean
  placeholder?: boolean
  block?: Block
  labBlocks?: LabBlock[]
  builtInLabId?: string
  lessonPage?: LessonPage
  isLessonPractice?: boolean
  isQuiz?: boolean
  isSummary?: boolean
}

function pageStickyCategory(page: LessonPage, kind: LessonPageKind | null): StickyNoteCategory {
  if (page.stage === 'interact' || page.trace || page.blocks.some(
    block => block.type === 'lab' || block.type === 'binary-traversal' || block.type === 'tree-representation',
  )) {
    return 'lab'
  }
  switch (kind) {
    case 'formal':
      return 'formula'
    case 'demo':
      return 'steps'
    case 'intuition':
    case 'transfer':
      return 'diagram'
    case 'counter':
      return 'quiz'
    default:
      return 'reading'
  }
}

function blockCategory(block: Block): { category: StickyNoteCategory; tag: string; preview: string } {
  switch (block.type) {
    case 'formula':
      return { category: 'formula', tag: '公式', preview: block.text }
    case 'steps':
      return {
        category: 'steps',
        tag: '推导',
        preview: block.steps.map(step => step.title).join(' → '),
      }
    case 'diagram':
      return {
        category: 'diagram',
        tag: block.layout === 'compare' ? '对比' : '图解',
        preview: block.items.map(item => item.title).join(' · '),
      }
    case 'prediction':
      return { category: 'quiz', tag: '预测', preview: block.question }
    case 'binary-traversal':
    case 'tree-representation':
    case 'lab':
      return { category: 'lab', tag: '互动', preview: '点击进入交互演练' }
    default:
      return { category: 'reading', tag: '讲解', preview: block.text }
  }
}

export function buildNodeNotes(
  projectFormat: Project['format'],
  node: KnowledgeNode,
  mastered = false,
  previewPages: LessonPage[] = [],
): NodeStickyNote[] {
  const notes: NodeStickyNote[] = []
  const rawPages = node.lesson?.pages?.length ? node.lesson.pages : previewPages

  if (rawPages.length > 0) {
    const seenIds = new Set<string>()
    const pages = rawPages.filter(page => {
      if (seenIds.has(page.id)) return false
      seenIds.add(page.id)
      return true
    })
    pages.forEach((page, index) => {
      const kind = resolvePageKind(page)
      const category = pageStickyCategory(page, kind)
      const tag = kind ? LESSON_KIND_META[kind].shortTag : `第 ${index + 1} 页`
      notes.push({
        id: `page:${page.id}`,
        category,
        kind,
        tag,
        title: page.title,
        preview: page.placeholder ? '该页暂不可用' : (page.claim || page.introduction),
        degraded: Boolean(page.degraded && !page.placeholder),
        placeholder: Boolean(page.placeholder),
        lessonPage: page,
      })
    })
    if (node.lesson && (node.lesson.practice_count > 0 || node.lesson.practice_pending)) {
      notes.push({
        id: 'lesson-practice',
        category: 'quiz',
        tag: mastered ? '已掌握' : '测验',
        title: '随堂测验',
        preview: node.lesson.practice_count > 0
          ? `共 ${node.lesson.practice_count} 组练习题，检验本节掌握情况`
          : '练习题生成中',
        done: mastered,
        isLessonPractice: true,
      })
    }
    return notes
  }

  const contentBlocks = node.blocks.filter(
    block => block.type !== 'lab' && (block.type !== 'text' || block.text.trim() !== node.summary.trim()),
  )
  const labBlocks = node.blocks.filter((block): block is LabBlock => block.type === 'lab')
  const builtInTitle = projectFormat === 'example' ? builtInLabs[node.id] : undefined

  contentBlocks.forEach((block, index) => {
    const meta = blockCategory(block)
    notes.push({
      id: `block:${index}`,
      category: meta.category,
      tag: meta.tag,
      title: block.title,
      preview: meta.preview,
      block,
    })
  })

  if (builtInTitle || labBlocks.length > 0) {
    notes.push({
      id: 'lab',
      category: 'lab',
      tag: '实验',
      title: builtInTitle ?? labBlocks[0].title,
      preview: '动手操作步骤，直观观察结构变化',
      labBlocks,
      builtInLabId: builtInTitle ? node.id : undefined,
    })
  }

  if (node.quiz) {
    notes.push({
      id: 'quiz',
      category: 'quiz',
      tag: mastered ? '已掌握' : '测验',
      title: '随堂测验',
      preview: node.quiz.question,
      done: mastered,
      isQuiz: true,
    })
  }

  if (notes.length === 0) {
    notes.push({
      id: 'summary',
      category: 'reading',
      tag: '概览',
      title: node.title,
      preview: node.summary,
      isSummary: true,
    })
  }

  return notes
}

const NOTE_STYLE: Record<StickyNoteCategory, {
  paper: string
  badge: string
  pinClass: string
  tapeClass: string
  foldClass: string
}> = {
  reading: {
    paper: 'border-amber-900/45 bg-[#fff8d8] text-stone-900 dark:border-amber-400/35 dark:bg-[#2c2516] dark:text-amber-50',
    badge: 'border border-amber-800/30 bg-amber-200/75 text-amber-950 dark:border-amber-400/35 dark:bg-amber-400/18 dark:text-amber-100',
    pinClass: 'fill-amber-600 dark:fill-amber-400',
    tapeClass: 'fill-amber-400/45 dark:fill-amber-300/25',
    foldClass: 'fill-[#f2de9b] dark:fill-[#4a3d20]',
  },
  formula: {
    paper: 'border-violet-900/40 bg-[#f4f0ff] text-stone-900 dark:border-violet-400/35 dark:bg-[#231d33] dark:text-violet-50',
    badge: 'border border-violet-800/30 bg-violet-200/75 text-violet-950 dark:border-violet-400/35 dark:bg-violet-400/18 dark:text-violet-100',
    pinClass: 'fill-violet-600 dark:fill-violet-400',
    tapeClass: 'fill-violet-400/40 dark:fill-violet-300/25',
    foldClass: 'fill-[#ddd3fb] dark:fill-[#3b3057]',
  },
  steps: {
    paper: 'border-sky-900/40 bg-[#ebf6ff] text-stone-900 dark:border-sky-400/35 dark:bg-[#172836] dark:text-sky-50',
    badge: 'border border-sky-800/30 bg-sky-200/75 text-sky-950 dark:border-sky-400/35 dark:bg-sky-400/18 dark:text-sky-100',
    pinClass: 'fill-sky-600 dark:fill-sky-400',
    tapeClass: 'fill-sky-400/40 dark:fill-sky-300/25',
    foldClass: 'fill-[#c8e6fb] dark:fill-[#254259]',
  },
  diagram: {
    paper: 'border-emerald-900/40 bg-[#e9fbf2] text-stone-900 dark:border-emerald-400/35 dark:bg-[#162d24] dark:text-emerald-50',
    badge: 'border border-emerald-800/30 bg-emerald-200/75 text-emerald-950 dark:border-emerald-400/35 dark:bg-emerald-400/18 dark:text-emerald-100',
    pinClass: 'fill-emerald-600 dark:fill-emerald-400',
    tapeClass: 'fill-emerald-400/40 dark:fill-emerald-300/25',
    foldClass: 'fill-[#c1f0d8] dark:fill-[#224739]',
  },
  lab: {
    paper: 'border-cyan-900/40 bg-[#e6f9fc] text-stone-900 dark:border-cyan-400/35 dark:bg-[#152c33] dark:text-cyan-50',
    badge: 'border border-cyan-800/30 bg-cyan-200/75 text-cyan-950 dark:border-cyan-400/35 dark:bg-cyan-400/18 dark:text-cyan-100',
    pinClass: 'fill-cyan-600 dark:fill-cyan-400',
    tapeClass: 'fill-cyan-400/40 dark:fill-cyan-300/25',
    foldClass: 'fill-[#bcecf4] dark:fill-[#214652]',
  },
  quiz: {
    paper: 'border-rose-900/40 bg-[#ffeef1] text-stone-900 dark:border-rose-400/35 dark:bg-[#331b22] dark:text-rose-50',
    badge: 'border border-rose-800/30 bg-rose-200/75 text-rose-950 dark:border-rose-400/35 dark:bg-rose-400/18 dark:text-rose-100',
    pinClass: 'fill-rose-600 dark:fill-rose-400',
    tapeClass: 'fill-rose-400/40 dark:fill-rose-300/25',
    foldClass: 'fill-[#fbcdd6] dark:fill-[#542a37]',
  },
}

function SketchFastener({ variant, pinClass, tapeClass }: {
  variant: 'tape' | 'pin'
  pinClass: string
  tapeClass: string
}) {
  if (variant === 'pin') {
    return (
      <svg
        viewBox="0 0 28 24"
        aria-hidden="true"
        className="pointer-events-none absolute -top-3 left-1/2 z-20 h-6 w-7 -translate-x-1/2 drop-shadow-xs"
      >
        <ellipse cx="15.5" cy="19.5" rx="5" ry="2" className="fill-foreground/20" />
        <path d="M14 14 L14 20.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
        <path
          d="M9.5 6.5 C9.2 4, 18.8 3.6, 18.6 6.8 C18.5 9.2, 16.5 11.4, 16.8 13.6 C15.2 14.3, 12.6 14.3, 11.2 13.5 C11.6 11.3, 9.7 9.1, 9.5 6.5 Z"
          className={pinClass}
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        <path d="M11.6 6.2 C12.5 5.4, 14.5 5.3, 15.6 5.9" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" fill="none" />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 68 18"
      aria-hidden="true"
      className="pointer-events-none absolute -top-2 left-1/2 z-20 h-4 w-14 -translate-x-1/2"
    >
      <path
        d="M3 3.5 L65 3.5 L63.5 9 L65 14.5 L3 14.5 L4.5 9 Z"
        className={tapeClass}
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M12 6.8 L56 6.8" stroke="currentColor" strokeOpacity="0.14" strokeWidth="1" strokeDasharray="4 4" />
    </svg>
  )
}

function SketchFoldCorner({ foldClass }: { foldClass: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="pointer-events-none absolute right-0 bottom-0 z-10 size-5"
    >
      <path d="M24 0 L24 24 L0 24 Z" className="fill-black/10 dark:fill-black/35" />
      <path
        d="M3 22 C8 16, 15 9, 22 3 C18 9, 17 15, 17.5 17.5 C15 17, 9 18, 3 22 Z"
        className={foldClass}
        stroke="currentColor"
        strokeOpacity="0.4"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SketchWavyRule() {
  return (
    <svg viewBox="0 0 120 6" aria-hidden="true" className="h-1.5 w-full text-current opacity-30">
      <path
        d="M1 3.2 Q15 1 30 3.2 T60 3.2 T90 3.2 T119 3.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

function NoteCategoryIcon({ category, kind, done }: {
  category: StickyNoteCategory
  kind?: LessonPageKind | null
  done?: boolean
}) {
  if (done) return <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
  if (kind) {
    const Icon = LESSON_KIND_META[kind].icon
    return <Icon className="size-3.5 shrink-0" />
  }
  switch (category) {
    case 'formula':
      return <Sigma className="size-3.5 shrink-0" />
    case 'steps':
      return <ListOrdered className="size-3.5 shrink-0" />
    case 'diagram':
      return <GitBranch className="size-3.5 shrink-0" />
    case 'lab':
      return <FlaskConical className="size-3.5 shrink-0" />
    case 'quiz':
      return <CircleHelp className="size-3.5 shrink-0" />
    default:
      return <BookOpen className="size-3.5 shrink-0" />
  }
}

interface NodeStickyNoteGridProps {
  notes: NodeStickyNote[]
  onSelectNote: (noteId: string) => void
}

export function NodeStickyNoteGrid({ notes, onSelectNote }: NodeStickyNoteGridProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const leaveTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])

  const count = notes.length
  const mid = (count - 1) / 2
  const angleStep = count <= 2 ? 7.5 : count === 3 ? 6.5 : count === 4 ? 5.5 : count === 5 ? 4.8 : count === 6 ? 4 : 3.2
  const spineStepY = count <= 2 ? 26 : count === 3 ? 22 : count === 4 ? 19 : count === 5 ? 16 : count === 6 ? 13 : Math.max(8.5, Math.floor(108 / Math.max(1, count - 1)))

  return (
    <div
      className="relative h-[430px] w-[332px] shrink-0"
      onPointerLeave={() => {
        window.clearTimeout(leaveTimer.current)
        setHoveredIndex(null)
      }}
    >
      {notes.map((note, idx) => {
        const style = NOTE_STYLE[note.category]
        const isHovered = hoveredIndex === idx
        const hasHover = hoveredIndex !== null
        const delta = idx - mid

        // Positive angle around right pivot lifts the left edge UP, so idx 0 sits at the top of the fan.
        let angle = -delta * angleStep
        let pullX = 0
        let spineY = delta * spineStepY
        let scale = 1
        // Always keep natural deck stacking order (never jump hovered card to top layer).
        const zIndex = idx + 1

        if (isHovered) {
          pullX = -34
          scale = 1.04
        } else if (hasHover && hoveredIndex !== null) {
          const dist = Math.abs(idx - hoveredIndex)
          if (idx < hoveredIndex) {
            const spreadUp = Math.max(4, 7.5 - (dist - 1) * 1.2)
            angle += spreadUp
            spineY -= 8
          } else {
            const spreadDown = Math.max(6, 12 - (dist - 1) * 1.8)
            angle -= spreadDown
            spineY += 24
          }
          scale = 0.98
        }

        angle = Math.max(-24, Math.min(24, angle))

        return (
          <Card
            key={note.id}
            role="button"
            tabIndex={0}
            aria-label={`打开便签：${note.title}`}
            onPointerEnter={() => {
              window.clearTimeout(leaveTimer.current)
              setHoveredIndex(idx)
            }}
            onPointerLeave={() => {
              window.clearTimeout(leaveTimer.current)
              leaveTimer.current = window.setTimeout(() => {
                setHoveredIndex(prev => (prev === idx ? null : prev))
              }, 35)
            }}
            onClick={event => {
              event.stopPropagation()
              onSelectNote(note.id)
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                event.stopPropagation()
                onSelectNote(note.id)
              }
            }}
            style={{
              top: `calc(50% - 60px + ${spineY}px)`,
              right: 8,
              zIndex,
              transformOrigin: '96% 50%',
              transform: `rotate(${angle}deg) translate3d(${pullX}px, 0, 0) scale(${scale})`,
            }}
            className={cn(
              'nodrag terra-sketch-note absolute flex h-[120px] w-[238px] cursor-pointer flex-col gap-1 overflow-visible border-[1.75px] pt-2.5 pb-2 text-left transition-[transform,opacity,box-shadow] duration-200 ease-out',
              style.paper,
              isHovered && 'terra-sketch-note-active ring-2 ring-primary/65',
              hasHover && !isHovered && 'opacity-85',
            )}
          >
            <CardContent className="relative z-10 space-y-1 px-3">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Badge variant="secondary" className={cn('h-5 shrink-0 gap-1 rounded-sm px-1.5 text-[10.5px] font-medium', style.badge)}>
                    <NoteCategoryIcon category={note.category} kind={note.kind} done={note.done} />
                    {note.tag}
                  </Badge>
                  <span className="truncate text-[12.5px] font-bold leading-snug">
                    {note.title}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] opacity-65">
                  {note.placeholder ? '暂缺' : note.degraded ? '简' : `#${String(idx + 1).padStart(2, '0')}`}
                </span>
              </div>
              <SketchWavyRule />
              <p className="line-clamp-2 pr-4 text-[11px] leading-relaxed opacity-85">
                {note.preview}
              </p>
            </CardContent>
            <SketchFoldCorner foldClass={style.foldClass} />
          </Card>
        )
      })}
    </div>
  )
}

function LessonGenerationInline({
  projectId,
  nodeId,
  onReady,
}: {
  projectId: string
  nodeId: string
  onReady: (project: Project, nodeId: string) => void
}) {
  const [job, setJob] = useState<LessonJob>({ state: 'queued', error: null })
  const [attempt, setAttempt] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    const startedAt = Date.now()
    setElapsedSec(0)
    const tick = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    const controller = new AbortController()
    let timer: number | undefined
    function fail(cause: unknown) {
      if (!controller.signal.aborted) setJob({ state: 'failed', error: errorText(cause) })
    }
    function finish(next: LessonJob) {
      if (next.project) {
        onReady(next.project, nodeId)
        return
      }
      void api.lessonJob(projectId, nodeId, controller.signal).then(latest => {
        if (controller.signal.aborted) return
        if (latest.project) onReady(latest.project, nodeId)
        else void api.project(projectId).then(full => {
          if (!controller.signal.aborted) onReady(full, nodeId)
        }).catch(fail)
      }).catch(fail)
    }
    function update(next: LessonJob) {
      if (controller.signal.aborted) return
      setJob(next)
      if (next.state === 'ready') {
        finish(next)
        return
      }
      if (next.state === 'queued' || next.state === 'running') {
        timer = window.setTimeout(() => {
          void api.lessonJob(projectId, nodeId, controller.signal).then(update).catch(fail)
        }, 1500)
      }
    }
    void api.requestLesson(projectId, nodeId, attempt > 0).then(update).catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      window.clearInterval(tick)
    }
  }, [projectId, nodeId, attempt, onReady])

  if (job.state === 'ready') return null
  if (job.state === 'failed') {
    return (
      <Alert variant="destructive">
        <AlertCircle className="size-4" />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{job.error || '本节微课生成失败。'}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setJob({ state: 'queued', error: null })
              setAttempt(v => v + 1)
            }}
          >
            重试生成
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-dashed bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground" role="status">
      <span className="flex items-center gap-2">
        <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary" />
        <span>{lessonPhaseLabel(job)}</span>
      </span>
      {elapsedSec > 0 && <span className="font-mono tabular-nums">{elapsedSec}s</span>}
    </div>
  )
}

interface ExpandedStickyNoteProps {
  project: Project
  node: KnowledgeNode
  notes: NodeStickyNote[]
  activeNoteId: string
  closing?: boolean
  modelConfigured?: boolean
  liveJob?: LessonJob | null
  elapsedSec?: number
  onRetryLesson?: () => void
  onSelectNote: (noteId: string) => void
  onFocusNodeById?: (nodeId: string) => void
  onReturnOverview?: () => void
  onBackToGrid: () => void
  onAskNode: (node: KnowledgeNode, draft?: string) => void
  onSource: (materialId: string, page: number) => void
  onProgress: (projectId: string, nodeId: string, progress: NodeProgress) => void
  onLessonCreated?: (project: Project, nodeId: string) => void
}

export function ExpandedStickyNote({
  project,
  node,
  notes,
  activeNoteId,
  closing = false,
  modelConfigured = false,
  liveJob,
  elapsedSec = 0,
  onRetryLesson,
  onSelectNote,
  onFocusNodeById,
  onReturnOverview,
  onBackToGrid,
  onAskNode,
  onSource,
  onProgress,
  onLessonCreated,
}: ExpandedStickyNoteProps) {
  const activeIndex = Math.max(0, notes.findIndex(item => item.id === activeNoteId))
  const note = notes[activeIndex] ?? notes[0]
  const saved = project.progress[node.id]
  const [selection, setSelection] = useState<number | null>(saved?.selected_option ?? null)
  const [result, setResult] = useState<{ correct: boolean; explanation?: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [generatedPracticeCount, setGeneratedPracticeCount] = useState(0)
  const [reviewBanner, setReviewBanner] = useState<{ pageId: string; hint: string } | null>(null)
  const inFlight = useRef(false)
  const activeTabRef = useRef<HTMLButtonElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSelection(saved?.selected_option ?? null)
    setResult(null)
    setError('')
    setGeneratedPracticeCount(0)
    setReviewBanner(null)
  }, [node.id, saved?.selected_option])

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [activeNoteId])

  const materialMap = new Map(project.materials.map(item => [item.id, item]))
  const refs = node.source_refs.length
    ? node.source_refs
    : project.materials[0]
      ? node.source_pages.map(page => ({ material_id: project.materials[0].id, page }))
      : []

  const pageTitles = useMemo(
    () => Object.fromEntries((node.lesson?.pages ?? []).map(item => [item.id, item.title])),
    [node.lesson?.pages],
  )

  const lessonPracticeCount = (node.lesson?.practice_count ?? 0) || generatedPracticeCount
  const hasQuizOrPractice = Boolean(node.quiz || lessonPracticeCount > 0 || node.lesson?.practice_pending)
  const needsCustomLesson = Boolean(
    project.format === 'custom' && !node.lesson && node.blocks.length === 0 && modelConfigured && onLessonCreated,
  )
  const previewPages = liveJob?.state === 'running' ? (liveJob.preview_pages ?? []) : []
  const isStreamingPreview = Boolean(
    !node.lesson && liveJob && (liveJob.state === 'queued' || liveJob.state === 'running') && previewPages.length > 0,
  )

  async function submitProgress(action: 'mark' | 'answer') {
    if (inFlight.current || (action === 'answer' && selection === null)) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const next = await api.progress(project.id, node.id, action, selection ?? undefined)
      onProgress(project.id, node.id, next.progress)
      if (typeof next.correct === 'boolean') {
        setResult({ correct: next.correct, explanation: next.explanation })
      }
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  if (!note) return null
  const style = NOTE_STYLE[note.category]
  const pageSources = note.lessonPage?.sources?.length ? note.lessonPage.sources : refs
  const hasNextNote = activeIndex < notes.length - 1
  const showFooterSources = !note.isLessonPractice && !(note.isSummary && needsCustomLesson) && pageSources.length > 0

  return (
    <Card
      data-closing={closing || undefined}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
      className="nodrag nowheel nopan terra-expanded-note terra-sketch-sheet relative flex h-[540px] w-[620px] flex-col gap-0 overflow-visible border-2 border-border bg-[#fffdf6] py-0 text-foreground dark:border-border dark:bg-card"
    >
      <SketchFastener variant="tape" pinClass={style.pinClass} tapeClass={style.tapeClass} />

      <div className="flex h-full w-full flex-col overflow-hidden rounded-[inherit]">
        <CardHeader className="shrink-0 space-y-2 border-b border-dashed border-border bg-muted/45 px-4 pt-4 pb-3 dark:bg-muted/35">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={onBackToGrid}
            >
              <ArrowLeft className="size-3.5" />
              便签墙
            </Button>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {note.lessonPage ? (
                <LessonPageBadges page={note.lessonPage} />
              ) : (
                <Badge variant="secondary" className={cn('h-5 gap-1 rounded-sm px-2 text-[11px]', style.badge)}>
                  <NoteCategoryIcon category={note.category} kind={note.kind} done={note.done} />
                  {note.tag}
                </Badge>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => onAskNode(node)}
              >
                <MessageSquare className="size-3.5" />
                问答
              </Button>
            </div>
          </div>

          {node.lesson?.goal && (
            <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
              {node.lesson.goal}
            </p>
          )}

          {notes.length > 1 && (
            <div className="terra-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {notes.map((item, idx) => (
                <Button
                  key={item.id}
                  ref={item.id === note.id ? activeTabRef : undefined}
                  type="button"
                  variant={item.id === note.id ? 'secondary' : 'ghost'}
                  size="sm"
                  className={cn(
                    'h-6 shrink-0 gap-1 rounded-sm border border-transparent px-2 text-[11px]',
                    item.id === note.id && 'border-border font-semibold shadow-xs',
                  )}
                  onClick={() => onSelectNote(item.id)}
                >
                  <span className="font-mono text-[10px] opacity-65">#{idx + 1}</span>
                  <span className="max-w-[96px] truncate">{item.title}</span>
                </Button>
              ))}
            </div>
          )}
        </CardHeader>

        <div ref={scrollRef} className="terra-sketch-lined terra-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {node.lesson?.status === 'partial' && (note.lessonPage || note.isLessonPractice) && (
            <LessonPartialAlert className="mb-3" />
          )}

          {note.block && <DocumentSection block={note.block} />}

          {note.isSummary && (
            <div className="space-y-3">
              <CardTitle className="text-lg">{node.title}</CardTitle>
              <LessonText className="text-sm leading-7 text-foreground/90" text={node.summary} />
              {needsCustomLesson && (
                liveJob !== undefined ? (
                  liveJob?.state === 'failed' ? (
                    <Alert variant="destructive">
                      <AlertCircle className="size-4" />
                      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                        <span>{liveJob.error || '本节微课生成失败。'}</span>
                        {onRetryLesson && (
                          <Button type="button" variant="outline" size="sm" onClick={onRetryLesson}>
                            重试生成
                          </Button>
                        )}
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-dashed bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground" role="status">
                      <span className="flex items-center gap-2">
                        <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary" />
                        <span>{lessonPhaseLabel(liveJob ?? { state: 'queued', error: null })}</span>
                      </span>
                      {elapsedSec > 0 && <span className="font-mono tabular-nums">{elapsedSec}s</span>}
                    </div>
                  )
                ) : onLessonCreated ? (
                  <LessonGenerationInline projectId={project.id} nodeId={node.id} onReady={onLessonCreated} />
                ) : null
              )}
            </div>
          )}

          {note.lessonPage && (
            <div className="space-y-4">
              <CardTitle className="text-lg">{note.lessonPage.title}</CardTitle>
              <LessonPageBody
                project={project}
                page={note.lessonPage}
                hideHeader
                hideSources
                reviewHint={reviewBanner?.pageId === note.lessonPage.id ? reviewBanner.hint : null}
                canGenerateLab={Boolean(node.can_generate_lab)}
                nodeId={node.id}
                onSource={onSource}
                onRelated={targetId => onFocusNodeById?.(targetId)}
                onNextPage={hasNextNote ? () => onSelectNote(notes[activeIndex + 1].id) : undefined}
                onReturnOverview={onReturnOverview ?? onBackToGrid}
                onExperimentReady={onLessonCreated}
              />
            </div>
          )}

          {note.isLessonPractice && (
            <div className="space-y-4">
              {lessonPracticeCount === 0 && node.lesson?.practice_pending && (
                <PracticeGeneration
                  projectId={project.id}
                  nodeId={node.id}
                  onReady={setGeneratedPracticeCount}
                />
              )}
              {lessonPracticeCount > 0 && (
                <PracticeReader
                  projectId={project.id}
                  nodeId={node.id}
                  count={lessonPracticeCount}
                  practicePending={Boolean(node.lesson?.practice_pending)}
                  pageTitles={pageTitles}
                  onProgress={onProgress}
                  onAsk={draft => onAskNode(node, draft)}
                  onResult={() => {}}
                  onReview={(pageId, hint) => {
                    setReviewBanner({ pageId, hint })
                    const targetNoteId = `page:${pageId}`
                    if (notes.some(item => item.id === targetNoteId)) {
                      onSelectNote(targetNoteId)
                    }
                  }}
                />
              )}
            </div>
          )}

          {(note.builtInLabId || (note.labBlocks && note.labBlocks.length > 0)) && (
            <div className="space-y-5">
              {note.labBlocks?.map(lab => (
                <DocumentSection key={lab.title} block={lab} />
              ))}
              {note.builtInLabId && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="size-4 text-primary" />
                    <h2 className="text-base font-semibold tracking-tight">{note.title}</h2>
                  </div>
                  <Card className="border-dashed bg-background/75 py-3 shadow-none">
                    <CardContent className="px-4">
                      <BuiltInLab id={note.builtInLabId} />
                    </CardContent>
                  </Card>
                </section>
              )}
            </div>
          )}

          {note.isQuiz && node.quiz && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <CircleHelp className="size-4 text-primary" />
                <h2 className="text-base font-semibold tracking-tight">随堂测验</h2>
              </div>
              <LessonText className="text-sm font-medium leading-relaxed text-foreground" text={node.quiz.question} />
              <RadioGroup
                value={selection !== null ? String(selection) : ''}
                onValueChange={val => {
                  if (busy || saved?.mastered) return
                  setSelection(Number(val))
                  setResult(null)
                }}
                disabled={busy || saved?.mastered}
                className="gap-2.5"
              >
                {node.quiz.options.map((option, index) => {
                  const optionId = `circle-quiz-${node.id}-${index}`
                  const isSelected = selection === index
                  return (
                    <Label
                      key={option}
                      htmlFor={optionId}
                      className={cn(
                        'flex items-center gap-3 rounded-md border border-dashed bg-background/85 px-3.5 py-2.5 text-sm font-normal transition-colors',
                        !(busy || saved?.mastered) && 'cursor-pointer hover:bg-accent/50',
                        isSelected && 'border-solid border-primary bg-accent/60',
                      )}
                    >
                      <RadioGroupItem id={optionId} value={String(index)} />
                      <Badge variant="outline" className="font-mono text-xs">
                        {String.fromCharCode(65 + index)}
                      </Badge>
                      <span className="flex-1 leading-snug">{option}</span>
                    </Label>
                  )
                })}
              </RadioGroup>

              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {result && (
                <Alert variant={result.correct ? 'default' : 'destructive'}>
                  {result.correct ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
                  <AlertTitle>{result.correct ? '回答正确' : '再试一次'}</AlertTitle>
                  {result.explanation && <AlertDescription>{result.explanation}</AlertDescription>}
                </Alert>
              )}

              <div className="flex justify-end">
                {saved?.mastered ? (
                  <Badge variant="secondary" className="gap-1.5 py-1 text-xs">
                    <CheckCircle2 className="size-3.5" />
                    已通过测验
                  </Badge>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={selection === null || busy}
                    onClick={() => void submitProgress('answer')}
                  >
                    {busy ? '提交中...' : '提交答案'}
                  </Button>
                )}
              </div>
            </div>
          )}

          {(showFooterSources || (!hasQuizOrPractice && !saved?.explored && !isStreamingPreview)) && (
            <>
              <Separator className="my-4 border-dashed" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {pageSources.map(ref => {
                    const material = materialMap.get(ref.material_id)
                    if (!material) return null
                    return (
                      <Button
                        key={`${ref.material_id}:${ref.page}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 text-xs"
                        onClick={() => onSource(material.id, ref.page)}
                      >
                        <FileText className="size-3" />
                        {sourceLabel(material.format, ref.page)}
                      </Button>
                    )
                  })}
                </div>
                {!hasQuizOrPractice && !saved?.explored && !isStreamingPreview && !note.isLessonPractice && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={busy}
                    onClick={() => void submitProgress('mark')}
                  >
                    标记已探索
                  </Button>
                )}
              </div>
            </>
          )}
        </div>

        {isStreamingPreview && liveJob && (
          <LessonPreviewProgress
            job={liveJob}
            previewCount={previewPages.length}
            elapsedSec={elapsedSec}
            className="shrink-0 border-dashed"
          />
        )}

        {notes.length > 1 && (
          <div className="flex shrink-0 items-center justify-between border-t border-dashed border-border bg-muted/35 px-4 py-2 dark:bg-muted/25">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs"
              disabled={activeIndex <= 0}
              onClick={() => onSelectNote(notes[activeIndex - 1].id)}
            >
              <ChevronLeft className="size-3.5" />
              上一便签
            </Button>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {activeIndex + 1} / {notes.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs"
              disabled={!hasNextNote}
              onClick={() => onSelectNote(notes[activeIndex + 1].id)}
            >
              下一便签
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        )}
      </div>
    </Card>
  )
}
