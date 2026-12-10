import { ArrowLeft, LoaderCircle, Maximize2, MessageSquare, Minimize2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { api, ApiError, errorText, type KnowledgeNode, type LessonJob, type NodeProgress, type Project, type Region } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { LessonReader } from './LessonReader'
import { DocumentCard } from './DocumentCard'
import { NodeIcon } from './NodeIcon'
import type { NodeOriginRect } from './OverviewAtlas'

const generationStatus: Record<NonNullable<LessonJob['phase']>, string> = {
  sources: '正在准备课件原图和文字。',
  evidence: '正在核对课件出处和关键知识。',
  composition: '正在编排这一节的讲解、实验和测验。',
  saving: '正在保存微课。',
}

interface DocumentFloatingViewerProps {
  project: Project
  region: Region
  regionIndex: number
  node: KnowledgeNode
  originRect?: NodeOriginRect | null
  canCloseOnEscape?: boolean
  fallbackFocus?: RefObject<HTMLButtonElement | null>
  tutorVisible?: boolean
  onStartClose?: () => void
  onClose: () => void
  onAskNode: (node: KnowledgeNode, draft?: string) => void
  modelConfigured: boolean
  onLessonCreated: (next: Project, nodeId: string) => void
  onRelated: (nodeId: string) => void
  onSource: (materialId: string, page: number) => void
  onProgress: (projectId: string, nodeId: string, progress: NodeProgress) => void
}

type PortalPhase = 'entering' | 'open' | 'closing'

function applyPortalGeometry(
  portalEl: HTMLElement,
  accent: string,
  origin?: NodeOriginRect | null,
) {
  const box = portalEl.getBoundingClientRect()
  const width = Math.max(box.width, 320)
  const height = Math.max(box.height, 320)
  const endX = width / 2
  const endY = height / 2
  const endR = Math.hypot(width, height) * 0.68

  let startX = endX
  let startY = endY
  let startR = 38

  if (origin && origin.width > 0 && origin.height > 0) {
    startX = (origin.left + origin.width / 2) - box.left
    startY = (origin.top + origin.height / 2) - box.top
    startR = Math.max(24, origin.width / 2)
  }

  const watermarkSize = Math.min(width * 0.56, height * 0.56, 384)
  const iconStartScale = Math.max(0.08, Math.min(0.45, (startR * 0.92) / Math.max(120, watermarkSize)))

  portalEl.style.setProperty('--portal-start-x', `${startX.toFixed(1)}px`)
  portalEl.style.setProperty('--portal-start-y', `${startY.toFixed(1)}px`)
  portalEl.style.setProperty('--portal-start-r', `${startR.toFixed(1)}px`)
  portalEl.style.setProperty('--portal-end-x', `${endX.toFixed(1)}px`)
  portalEl.style.setProperty('--portal-end-y', `${endY.toFixed(1)}px`)
  portalEl.style.setProperty('--portal-end-r', `${endR.toFixed(1)}px`)
  portalEl.style.setProperty('--portal-icon-dx', `${(startX - endX).toFixed(1)}px`)
  portalEl.style.setProperty('--portal-icon-dy', `${(startY - endY).toFixed(1)}px`)
  portalEl.style.setProperty('--portal-icon-scale', iconStartScale.toFixed(4))
  portalEl.style.setProperty('--portal-accent', accent)
}

export function DocumentFloatingViewer({
  project,
  region,
  regionIndex,
  node,
  originRect,
  canCloseOnEscape = true,
  fallbackFocus,
  tutorVisible,
  onStartClose,
  onClose,
  onAskNode,
  modelConfigured,
  onLessonCreated,
  onRelated,
  onSource,
  onProgress,
}: DocumentFloatingViewerProps) {
  const closeButton = useRef<HTMLButtonElement>(null)
  const portalRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<number | undefined>(undefined)
  const closingRef = useRef(false)
  const [phase, setPhase] = useState<PortalPhase>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'open'
      : 'entering'
  )
  const [fullscreen, setFullscreen] = useState(false)
  const [retry, setRetry] = useState(0)
  const [requested, setRequested] = useState(false)
  const [job, setJob] = useState<LessonJob>({ state: 'queued', error: null })
  const [reconnecting, setReconnecting] = useState(false)
  const tone = regionTone(regionIndex)
  const shouldPrepare = !node.lesson && modelConfigured &&
    (requested || (project.format === 'custom' && node.blocks.length === 0))

  useLayoutEffect(() => {
    const portalEl = portalRef.current
    if (!portalEl) return
    applyPortalGeometry(portalEl, tone.stroke, originRect)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('open')
      return
    }
    // Commit starting circular portal clip before expanding.
    void portalEl.offsetWidth
    const frame = requestAnimationFrame(() => setPhase('open'))
    return () => cancelAnimationFrame(frame)
    // Run only once on mount for this node (component is keyed by node.id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), [])

  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    onStartClose?.()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !portalRef.current) {
      onClose()
      return
    }
    // Camera has already centered the circle behind the portal, so shrink straight into screen center.
    applyPortalGeometry(portalRef.current, tone.stroke, null)
    setPhase('closing')
    closeTimerRef.current = window.setTimeout(() => {
      onClose()
    }, 360)
  }, [onClose, onStartClose, tone.stroke])

  useEffect(() => {
    if (!shouldPrepare) return
    const controller = new AbortController()
    let timer: number | undefined
    let connectionFailures = 0

    function recover(cause: unknown, again: () => Promise<void>) {
      if (controller.signal.aborted) return
      if (cause instanceof ApiError && (cause.status === undefined || [502, 503, 504].includes(cause.status))) {
        setReconnecting(true)
        connectionFailures += 1
        timer = window.setTimeout(() => void again(), Math.min(5000, 1500 * connectionFailures))
      } else {
        setReconnecting(false)
        setJob({ state: 'failed', error: errorText(cause) })
      }
    }

    async function poll() {
      try {
        const next = await api.lessonJob(project.id, node.id, controller.signal)
        if (controller.signal.aborted) return
        connectionFailures = 0
        setReconnecting(false)
        if (next.state === 'ready' && next.project) {
          onLessonCreated(next.project, node.id)
          return
        }
        if (next.state === 'idle') {
          await submit(false)
          return
        }
        setJob(next)
        if (next.state !== 'failed') timer = window.setTimeout(() => void poll(), 1500)
      } catch (cause) {
        recover(cause, poll)
      }
    }

    async function submit(retryFailed: boolean) {
      try {
        const next = await api.requestLesson(project.id, node.id, retryFailed)
        if (controller.signal.aborted) return
        connectionFailures = 0
        setReconnecting(false)
        setJob(next)
        if (next.state !== 'failed') await poll()
      } catch (cause) {
        recover(cause, () => submit(retryFailed))
      }
    }

    void submit(retry > 0)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [shouldPrepare, retry, project.id, node.id, onLessonCreated])

  useEffect(() => {
    const opener = document.activeElement
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
        else fallbackFocus?.current?.focus({ preventScroll: true })
      })
    }
  }, [fallbackFocus])

  useEffect(() => {
    if (!canCloseOnEscape) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (fullscreen) setFullscreen(false)
      else requestClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canCloseOnEscape, fullscreen, requestClose])

  return (
    <div
      ref={portalRef}
      className="terra-node-portal dark absolute inset-0 z-20 flex flex-col overflow-hidden"
      role="region"
      data-portal-phase={phase}
      data-tutor-open={tutorVisible || undefined}
      data-fullscreen={fullscreen || undefined}
      aria-label={node.title}
    >
      <div className="terra-node-portal-glow" aria-hidden="true" />

      <div className="terra-node-portal-icon" aria-hidden="true">
        <NodeIcon
          node={node}
          strokeWidth={1.3}
          className="terra-node-portal-icon-svg"
        />
      </div>

      <header className="terra-node-portal-header relative z-10 flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            ref={closeButton}
            className="h-7 gap-1.5 px-2 text-xs text-foreground"
            aria-label="返回地图"
            onClick={requestClose}
          >
            <ArrowLeft className="size-3.5" />
            <span>返回地图</span>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5">
            <NodeIcon node={node} className="size-3.5 text-sky-200" />
          </span>
          <span className="hidden truncate sm:inline">{region.title}</span>
          <span className="hidden sm:inline">/</span>
          <span className="truncate font-medium text-foreground">{node.title}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!node.lesson && modelConfigured && !shouldPrepare && (
            <Button type="button" size="sm" onClick={() => setRequested(true)}>生成微课</Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            aria-label="关联到问答"
            onClick={() => onAskNode(node)}
          >
            <MessageSquare className="size-3.5" />
            <span className="hidden sm:inline">关联到问答</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-pressed={fullscreen}
            aria-label={fullscreen ? '退出全屏阅读' : '全屏阅读'}
            title={fullscreen ? '退出全屏阅读' : '全屏阅读'}
            onClick={() => setFullscreen(open => !open)}
          >
            {fullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </Button>
        </div>
      </header>

      <div
        className="terra-node-portal-body relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
        role="region"
        aria-label="课程阅读区"
        data-lesson-scroll
        tabIndex={0}
      >
        <div className={`mx-auto w-full px-4 py-6 sm:px-8 sm:py-8 ${node.lesson ? 'max-w-6xl' : 'max-w-4xl'}`}>
          {node.lesson ? (
            <LessonReader
              key={node.id}
              project={project}
              node={node}
              lesson={node.lesson}
              onProgress={onProgress}
              onSource={onSource}
              onRelated={onRelated}
              onExperimentReady={onLessonCreated}
              onAsk={modelConfigured ? question => onAskNode(node, question) : undefined}
            />
          ) : node.blocks.length === 0 || shouldPrepare ? (
            <section className="space-y-4" aria-label="微课准备状态">
              <h2 className="text-2xl font-bold">{node.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{node.summary}</p>
              {shouldPrepare ? job.state === 'failed' ? (
                <Alert variant="destructive">
                  <AlertDescription className="flex flex-wrap items-center gap-3">
                    {job.error || '微课暂时无法生成。'}
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                      setJob({ state: 'queued', error: null })
                      setRetry(current => current + 1)
                    }}>重试生成</Button>
                  </AlertDescription>
                </Alert>
              ) : (
                <p role="status" className="flex items-center gap-2 text-sm">
                  <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  {reconnecting ? '本地服务暂时断开，正在恢复连接。'
                    : job.retrying ? '模型服务暂时繁忙，本节会自动重试。'
                      : job.state === 'queued' ? '本节已优先排队，你可以继续探索地图。'
                        : generationStatus[job.phase ?? 'composition']}
                </p>
              ) : <p className="text-sm text-muted-foreground">配置模型后即可生成这一节的微课。</p>}
              <div className="flex flex-wrap gap-2" aria-label="课件依据">
                {node.source_refs.map(source => (
                  <Button
                    key={`${source.material_id}:${source.page}`}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onSource(source.material_id, source.page)}
                  >
                    {project.materials.find(material => material.id === source.material_id)?.filename ?? '课件'} · 第 {source.page} 页
                  </Button>
                ))}
              </div>
            </section>
          ) : (
            <DocumentCard
              project={project}
              region={region}
              regionIndex={regionIndex}
              node={node}
              className="border-t-0 border-r-0 border-b-0 bg-transparent shadow-none"
              onSource={onSource}
              onProgress={onProgress}
            />
          )}
        </div>
      </div>
    </div>
  )
}
