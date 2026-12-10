import dagre from '@dagrejs/dagre'
import {
  Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap,
  Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type Node, type NodeProps, type Viewport,
} from '@xyflow/react'
import {
  CheckCircle2, ChevronLeft, ChevronRight, Circle, CircleHelp,
  Compass, LoaderCircle, Maximize2, MessageSquare,
} from 'lucide-react'
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api, errorText, type KnowledgeNode, type LessonJob, type NodeProgress, type Project, type Region } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'
import { lessonPhaseLabel } from './LessonReader'
import { buildNodeNotes, ExpandedStickyNote, NodeStickyNoteGrid } from './NodeCircleNotes'
import { NodeIcon } from './NodeIcon'
import { PonderStage } from './PonderStage'

const CIRCLE_DIAMETER = 860
const TITLE_AREA_HEIGHT = 224
const NODE_WIDTH = CIRCLE_DIAMETER
const NODE_HEIGHT = CIRCLE_DIAMETER + TITLE_AREA_HEIGHT

const ZOOM_ENTER_DETAIL = 0.38
const ZOOM_EXIT_DETAIL = 0.33
const MIN_ZOOM = 0.05
const MAX_ZOOM = 2.8
const WHEEL_ZOOM_MULTIPLIER = 2
const WHEEL_ZOOM_DAMPING = 16
const PONDER_HOLD_MS = 600

interface ExpandedNoteState {
  nodeId: string
  noteId: string
  closing?: boolean
}

interface AtlasRuntimeState {
  project: Project
  inCircleMode: boolean
  isZoomedIn: boolean
  hoveredId: string | null
  focusedNodeId: string | null
  expandedNote: ExpandedNoteState | null
  autoPlaySignal: { nodeId: string; seq: number } | null
  visibleInteriorIds: Set<string>
  connected: Set<string>
  liveLessonJob: { nodeId: string; job: LessonJob; startedAt: number } | null
  elapsedSec: number
  onRetryLesson: (nodeId: string) => void
  onReturnOverview: () => void
}

const AtlasRuntimeContext = createContext<AtlasRuntimeState | null>(null)

interface TechNodeData extends Record<string, unknown> {
  projectFormat: Project['format']
  modelConfigured: boolean
  node: KnowledgeNode
  region: Region
  regionIndex: number
  direction: 'LR' | 'TB'
  onHoverStart: (nodeId: string) => void
  onHoverEnd: (nodeId: string) => void
  onEnterCircle: (node: KnowledgeNode, region: Region) => void
  onFocusNodeById: (nodeId: string) => void
  onSelectNote: (node: KnowledgeNode, region: Region, noteId: string | null) => void
  onAskNode: (node: KnowledgeNode, draft?: string) => void
  onSource: (materialId: string, page: number) => void
  onProgress: (projectId: string, nodeId: string, progress: NodeProgress) => void
  onLessonCreated?: (project: Project, nodeId: string) => void
}

const TechTreeNodeCircle = memo(function TechTreeNodeCircle({ data }: NodeProps<Node<TechNodeData>>) {
  const runtime = useContext(AtlasRuntimeContext)
  const tone = regionTone(data.regionIndex)
  const isVertical = data.direction === 'TB'
  const inCircleMode = Boolean(runtime?.inCircleMode)
  const isZoomedIn = Boolean(runtime?.isZoomedIn)
  const progress = runtime?.project.progress[data.node.id]
  const explored = Boolean(progress?.explored)
  const mastered = Boolean(progress?.mastered)
  const isFocused = runtime?.focusedNodeId === data.node.id
  const canInteractInside = Boolean(inCircleMode && isFocused && isZoomedIn)
  const showInterior = Boolean(inCircleMode && runtime?.visibleInteriorIds.has(data.node.id))
  const nodeLiveJob = runtime?.liveLessonJob?.nodeId === data.node.id ? runtime.liveLessonJob.job : null
  const livePreviewPages = useMemo(
    () => (nodeLiveJob?.state === 'running' ? (nodeLiveJob.preview_pages ?? []) : []),
    [nodeLiveJob],
  )
  const notes = useMemo(
    () => (showInterior ? buildNodeNotes(data.projectFormat, data.node, mastered, livePreviewPages) : []),
    [showInterior, data.projectFormat, data.node, mastered, livePreviewPages],
  )
  const activeExpanded = showInterior && runtime?.expandedNote?.nodeId === data.node.id
    ? runtime.expandedNote
    : null
  const isExpanded = Boolean(activeExpanded)
  const isClosing = Boolean(activeExpanded?.closing)
  const fanHidden = isExpanded && !isClosing
  const isHovered = Boolean(!inCircleMode && runtime?.hoveredId === data.node.id)
  const isDimmed = Boolean(!inCircleMode && runtime?.hoveredId && !runtime.connected.has(data.node.id))

  return (
    <div
      data-note-expanded={isExpanded || undefined}
      className={cn(
        'terra-circle-node relative flex flex-col items-center select-none transition-opacity duration-200',
        isDimmed ? 'opacity-25' : 'opacity-100',
      )}
      style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}
    >
      <div
        data-node-circle={data.node.id}
        data-focused={isFocused || undefined}
        data-hovered={isHovered || undefined}
        onPointerEnter={() => {
          if (!inCircleMode) data.onHoverStart(data.node.id)
        }}
        onPointerMove={() => {
          if (!inCircleMode && !isHovered) data.onHoverStart(data.node.id)
        }}
        onPointerLeave={() => {
          if (!inCircleMode) data.onHoverEnd(data.node.id)
        }}
        onClick={event => {
          if (isExpanded && !isClosing) {
            event.stopPropagation()
            data.onSelectNote(data.node, data.region, null)
            return
          }
          if (!canInteractInside) {
            event.stopPropagation()
            data.onEnterCircle(data.node, data.region)
          }
        }}
        className={cn(
          'terra-circle-shell relative flex shrink-0 flex-col items-center justify-center rounded-full',
          (!canInteractInside || isExpanded) && 'cursor-pointer',
          tone.circleBorder,
          tone.circleSurface,
          mastered && 'ring-8 ring-primary/25',
          isHovered && 'ring-[12px] ring-primary/35',
          inCircleMode && isFocused && 'ring-4 ring-primary/40 shadow-xl',
        )}
        style={{ width: CIRCLE_DIAMETER, height: CIRCLE_DIAMETER }}
      >
        <Handle
          type="target"
          position={Position.Left}
          className="size-4! border-2! border-background! bg-muted-foreground!"
        />
        <Handle
          type="target"
          position={Position.Top}
          id="top"
          className="size-4! border-2! border-background! bg-muted-foreground!"
        />

        {/* Icon that smoothly fades into a centered background watermark as zoom increases */}
        <div className="terra-circle-icon-layer pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-full">
          <NodeIcon
            node={data.node}
            strokeWidth={1.5}
            className={cn('terra-circle-icon-svg size-[380px]', tone.icon)}
          />
        </div>

        {/* Status badge visible in macro icon mode */}
        <span
          className="terra-circle-macro-badge pointer-events-none absolute right-8 bottom-8 flex size-[142px] items-center justify-center rounded-full border-4 border-border bg-card shadow-md"
          aria-label={mastered ? '已掌握' : explored ? '已探索' : (data.node.lesson ? data.node.lesson.practice_count > 0 : data.node.quiz !== null) ? '含测验' : '未探索'}
        >
          {explored ? (
            <CheckCircle2 className="size-20 text-primary" />
          ) : (data.node.lesson ? data.node.lesson.practice_count > 0 : data.node.quiz !== null) ? (
            <CircleHelp className="size-20 text-muted-foreground" />
          ) : (
            <Circle className="size-16 text-muted-foreground/55" />
          )}
        </span>

        {/* Interior: Top identity bar + Left Ponder stage + Right fanned sticky-note deck */}
        {showInterior && (
          <div
            data-fan-hidden={fanHidden || undefined}
            aria-hidden={fanHidden || undefined}
            className={cn(
              'terra-circle-interior relative z-10 flex h-full w-full flex-col items-center justify-center gap-4 px-14 py-12 transition-opacity duration-200',
              fanHidden ? 'pointer-events-none opacity-0' : 'opacity-100',
            )}
          >
            <div className="flex max-w-[560px] flex-col items-center gap-1.5 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <Badge variant="secondary" className={cn('h-5 px-2 text-[11px]', tone.badge)}>
                  {data.region.title}
                </Badge>
                {explored && (
                  <Badge variant="outline" className="h-5 gap-1 bg-background/85 px-2 text-[11px]">
                    <CheckCircle2 className="size-3 text-primary" />
                    {mastered ? '已掌握' : '已探索'}
                  </Badge>
                )}
                {data.node.lesson?.status === 'partial' && (
                  <Badge variant="outline" className="h-5 border-amber-500/45 bg-background/85 px-2 text-[11px] text-amber-700 dark:text-amber-300">
                    部分待完善
                  </Badge>
                )}
                {nodeLiveJob && (nodeLiveJob.state === 'queued' || nodeLiveJob.state === 'running') && (
                  <Badge variant="outline" className="h-5 gap-1 bg-background/85 px-2 text-[11px]">
                    <LoaderCircle className="size-3 animate-spin text-primary" />
                    {livePreviewPages.length > 0 && nodeLiveJob.total_pages
                      ? `已就绪 ${nodeLiveJob.ready_pages ?? livePreviewPages.length}/${nodeLiveJob.total_pages} 页`
                      : lessonPhaseLabel(nodeLiveJob)}
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="nodrag h-5 gap-1 bg-background/85 px-2 text-[11px]"
                  onClick={event => {
                    event.stopPropagation()
                    data.onAskNode(data.node)
                  }}
                >
                  <MessageSquare className="size-3" />
                  问答
                </Button>
                <Badge variant="outline" className="h-5 bg-background/75 px-2 font-mono text-[10.5px]">
                  {notes.length} 张便签
                </Badge>
              </div>
              <h3 className="text-2xl font-bold tracking-tight text-foreground">
                {data.node.title}
              </h3>
              <p className="line-clamp-1 max-w-[520px] text-xs text-muted-foreground">
                {data.node.lesson?.goal || data.node.summary}
              </p>
            </div>

            <div className="flex w-full items-center justify-between gap-3">
              <div className="w-[412px] shrink-0">
                {data.node.ponder ? (
                  <PonderStage
                    scene={data.node.ponder}
                    active={Boolean(canInteractInside && !isExpanded)}
                    autoPlayToken={runtime?.autoPlaySignal?.nodeId === data.node.id ? runtime.autoPlaySignal.seq : 0}
                  />
                ) : (
                  <div className="rounded-xl border border-dashed bg-background/70 p-4 text-xs text-muted-foreground">
                    {data.node.summary}
                  </div>
                )}
              </div>

              <div className={cn('flex flex-1 items-center justify-end', !canInteractInside && 'pointer-events-none')}>
                <NodeStickyNoteGrid
                  notes={notes}
                  onSelectNote={noteId => data.onSelectNote(data.node, data.region, noteId)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Expanded sticky note (Layer 3) centered right inside the circle */}
        {activeExpanded && runtime && (
          <div
            className={cn(
              'absolute inset-0 z-20 flex items-center justify-center',
              isClosing && 'pointer-events-none',
            )}
          >
            <ExpandedStickyNote
              project={runtime.project}
              node={data.node}
              notes={notes}
              activeNoteId={activeExpanded.noteId}
              closing={isClosing}
              modelConfigured={data.modelConfigured}
              liveJob={nodeLiveJob}
              elapsedSec={nodeLiveJob ? runtime.elapsedSec : 0}
              onRetryLesson={() => runtime.onRetryLesson(data.node.id)}
              onSelectNote={noteId => data.onSelectNote(data.node, data.region, noteId)}
              onFocusNodeById={data.onFocusNodeById}
              onReturnOverview={runtime.onReturnOverview}
              onBackToGrid={() => data.onSelectNote(data.node, data.region, null)}
              onAskNode={data.onAskNode}
              onSource={data.onSource}
              onProgress={data.onProgress}
              onLessonCreated={data.onLessonCreated}
            />
          </div>
        )}

        <Handle
          type="source"
          position={Position.Right}
          className="size-4! border-2! border-background! bg-muted-foreground!"
        />
        {!isVertical && (
          <Handle
            type="source"
            position={Position.Bottom}
            id="bottom"
            className="size-4! border-2! border-background! bg-muted-foreground!"
          />
        )}
      </div>

      {/* Macro title rendered underneath the circular node */}
      <span
        title={data.node.title}
        className="terra-circle-macro-title pointer-events-none mt-6 line-clamp-2 max-w-[860px] text-center text-[66px] font-bold leading-[1.2] text-foreground"
      >
        {data.node.title}
      </span>

      {isVertical && (
        <Handle
          type="source"
          position={Position.Bottom}
          id="bottom"
          className="size-4! border-2! border-background! bg-muted-foreground!"
        />
      )}
    </div>
  )
})

const techNodeTypes = { techNode: TechTreeNodeCircle }

function computeTechTreeLayout(
  regions: Region[],
  edges: Project['edges'],
  direction: 'LR' | 'TB',
  regionFilter: string,
) {
  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 220 : 240,
    ranksep: direction === 'LR' ? 380 : 340,
    marginx: 220,
    marginy: 220,
  })

  const includedRegions = regions.filter(r => regionFilter === 'all' || r.id === regionFilter)
  const includedIds = new Set(includedRegions.flatMap(r => r.nodes.map(n => n.id)))

  includedRegions.forEach(region => {
    region.nodes.forEach(node => {
      graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
    })
  })

  const activeEdges = edges.filter(e => includedIds.has(e.source) && includedIds.has(e.target))
  activeEdges.forEach(edge => {
    graph.setEdge(edge.source, edge.target)
  })

  dagre.layout(graph)

  const positions = new Map<string, { x: number; y: number }>()
  for (const id of includedIds) {
    const pos = graph.node(id)
    if (pos) {
      positions.set(id, { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 })
    }
  }

  return { positions, activeEdges, includedRegions }
}

interface OverviewAtlasProps {
  project: Project
  activeNodeId: string | null
  focusRequest?: { nodeId: string; seq: number } | null
  modelConfigured?: boolean
  onFocusNode: (node: KnowledgeNode | null, region: Region | null) => void
  onAskNode: (node: KnowledgeNode, draft?: string) => void
  onSource: (materialId: string, page: number) => void
  onProgress: (projectId: string, nodeId: string, progress: NodeProgress) => void
  onLessonCreated?: (project: Project, nodeId: string) => void
}

function OverviewAtlasInner({
  project,
  activeNodeId,
  focusRequest,
  modelConfigured = false,
  onFocusNode,
  onAskNode,
  onSource,
  onProgress,
  onLessonCreated,
}: OverviewAtlasProps) {
  const { fitView, getViewport, setCenter, setViewport } = useReactFlow()
  const surfaceRef = useRef<HTMLDivElement>(null)
  const [direction, setDirection] = useState<'LR' | 'TB'>('LR')
  const [regionFilter, setRegionFilter] = useState<string>('all')
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [inCircleMode, setInCircleMode] = useState(false)
  const [isZoomedIn, setIsZoomedIn] = useState(false)
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(activeNodeId)
  const [expandedNote, setExpandedNote] = useState<ExpandedNoteState | null>(null)
  const [visibleInteriorIds, setVisibleInteriorIds] = useState<Set<string>>(() => new Set())
  const [autoPlaySignal, setAutoPlaySignal] = useState<{ nodeId: string; seq: number } | null>(null)
  const [ponderHoldingId, setPonderHoldingId] = useState<string | null>(null)
  const [ponderCharge, setPonderCharge] = useState(0)
  const [liveLessonJob, setLiveLessonJob] = useState<{
    nodeId: string
    job: LessonJob
    startedAt: number
  } | null>(null)
  const [retryRequest, setRetryRequest] = useState<{ nodeId: string; seq: number }>({ nodeId: '', seq: 0 })
  const [elapsedSec, setElapsedSec] = useState(0)
  const onLessonCreatedRef = useRef(onLessonCreated)
  onLessonCreatedRef.current = onLessonCreated

  const inCircleRef = useRef(false)
  const isZoomedInRef = useRef(false)
  const autoPlaySeqRef = useRef(0)
  const focusedRef = useRef<string | null>(activeNodeId)
  const hoveredRef = useRef<string | null>(null)
  hoveredRef.current = hoveredId
  const expandedNoteRef = useRef<ExpandedNoteState | null>(null)
  expandedNoteRef.current = expandedNote
  const visibleInteriorRef = useRef<Set<string>>(new Set())
  const mountedLayoutRef = useRef(false)
  const flyingRef = useRef(false)
  const flightFrameRef = useRef<number | undefined>(undefined)
  const flightFallbackTimer = useRef<number | undefined>(undefined)
  const ponderHoldFrameRef = useRef<number | undefined>(undefined)
  const wheelAnimRef = useRef<{
    active: boolean
    targetZoom: number
    anchorX: number
    anchorY: number
    rafId: number | undefined
    lastTime: number
  }>({ active: false, targetZoom: 1, anchorX: 0, anchorY: 0, rafId: undefined, lastTime: 0 })
  const lastFocusSeq = useRef(0)
  const hoverLeaveTimer = useRef<number | undefined>(undefined)
  const closeNoteTimer = useRef<number | undefined>(undefined)
  const onFocusNodeRef = useRef(onFocusNode)
  onFocusNodeRef.current = onFocusNode

  const cancelWheelZoom = useCallback(() => {
    const anim = wheelAnimRef.current
    if (anim.rafId !== undefined) {
      cancelAnimationFrame(anim.rafId)
      anim.rafId = undefined
    }
    anim.active = false
  }, [])

  useEffect(() => () => {
    window.clearTimeout(hoverLeaveTimer.current)
    window.clearTimeout(closeNoteTimer.current)
    window.clearTimeout(flightFallbackTimer.current)
    if (flightFrameRef.current !== undefined) cancelAnimationFrame(flightFrameRef.current)
    if (ponderHoldFrameRef.current !== undefined) cancelAnimationFrame(ponderHoldFrameRef.current)
    cancelWheelZoom()
  }, [cancelWheelZoom])

  const closeExpandedNote = useCallback((immediate = false) => {
    const current = expandedNoteRef.current
    if (!current) return
    if (immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.clearTimeout(closeNoteTimer.current)
      setExpandedNote(null)
      return
    }
    if (current.closing) return
    window.clearTimeout(closeNoteTimer.current)
    setExpandedNote({ ...current, closing: true })
    closeNoteTimer.current = window.setTimeout(() => {
      setExpandedNote(prev => (prev?.closing ? null : prev))
    }, 220)
  }, [])

  const handleHoverStart = useCallback((nodeId: string) => {
    window.clearTimeout(hoverLeaveTimer.current)
    setHoveredId(prev => (prev === nodeId ? prev : nodeId))
  }, [])

  const handleHoverEnd = useCallback((nodeId: string) => {
    window.clearTimeout(hoverLeaveTimer.current)
    hoverLeaveTimer.current = window.setTimeout(() => {
      setHoveredId(prev => (prev === nodeId ? null : prev))
    }, 40)
  }, [])

  const { positions, activeEdges, includedRegions } = useMemo(
    () => computeTechTreeLayout(project.regions, project.edges, direction, regionFilter),
    [project.regions, project.edges, direction, regionFilter],
  )

  const orderedEntries = useMemo(
    () => includedRegions.flatMap(region => region.nodes.map(node => ({ node, region }))),
    [includedRegions],
  )

  const entryById = useMemo(
    () => new Map(orderedEntries.map(entry => [entry.node.id, entry] as const)),
    [orderedEntries],
  )
  const entryByIdRef = useRef(entryById)
  entryByIdRef.current = entryById

  const computeCircleZoom = useCallback(() => {
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return 1.35
    const padX = rect.width < 640 ? 8 : 36
    const padY = rect.height < 640 ? 16 : 24
    const fit = Math.min((rect.width - padX) / CIRCLE_DIAMETER, (rect.height - padY) / CIRCLE_DIAMETER) * 1.52
    const maxByWidth = Math.max(0.65, (rect.width - 24) / 780)
    return Math.min(2.2, maxByWidth, Math.max(0.65, fit))
  }, [])

  const commitFocusToParent = useCallback((nodeId: string | null) => {
    const entry = nodeId ? entryById.get(nodeId) ?? null : null
    onFocusNodeRef.current(entry?.node ?? null, entry?.region ?? null)
  }, [entryById])

  const setFocused = useCallback((nodeId: string | null, notifyParent = true) => {
    if (focusedRef.current === nodeId) return
    focusedRef.current = nodeId
    setFocusedNodeId(nodeId)
    if (notifyParent) commitFocusToParent(nodeId)
  }, [commitFocusToParent])

  const updateVisibleInteriors = useCallback((nextSet: Set<string>) => {
    const prev = visibleInteriorRef.current
    if (prev.size === nextSet.size) {
      let same = true
      for (const id of nextSet) {
        if (!prev.has(id)) {
          same = false
          break
        }
      }
      if (same) return
    }
    visibleInteriorRef.current = nextSet
    setVisibleInteriorIds(nextSet)
  }, [])

  const flyToCircle = useCallback((nodeId: string, duration = 460, autoPlayPonder = false) => {
    const pos = positions.get(nodeId)
    if (!pos) return
    setAutoPlaySignal(autoPlayPonder ? { nodeId, seq: ++autoPlaySeqRef.current } : null)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const cx = pos.x + NODE_WIDTH / 2
    const cy = pos.y + CIRCLE_DIAMETER / 2
    const zoom = computeCircleZoom()

    if (flightFrameRef.current !== undefined) cancelAnimationFrame(flightFrameRef.current)
    window.clearTimeout(flightFallbackTimer.current)
    cancelWheelZoom()

    if (expandedNoteRef.current && expandedNoteRef.current.nodeId !== nodeId) {
      closeExpandedNote()
    }

    const alreadyInCircle = inCircleRef.current
    setHoveredId(null)
    flyingRef.current = !reduced

    const launchFlight = () => {
      void setCenter(cx, cy, { zoom, duration: reduced ? 0 : duration })
      // Safety fallback in case a zero-distance setCenter skips onMoveEnd.
      flightFallbackTimer.current = window.setTimeout(() => {
        if (!flyingRef.current) return
        flyingRef.current = false
        inCircleRef.current = true
        setInCircleMode(true)
        isZoomedInRef.current = true
        setIsZoomedIn(true)
        updateVisibleInteriors(new Set([nodeId]))
        setFocused(nodeId, true)
      }, (reduced ? 0 : duration) + 80)
    }

    if (alreadyInCircle) {
      // Keep source circle mounted while pre-mounting destination so there is zero mid-flight React work.
      const nextVisible = new Set<string>(visibleInteriorRef.current)
      nextVisible.add(nodeId)
      updateVisibleInteriors(nextVisible)
      setFocused(nodeId, false)
      if (reduced) {
        launchFlight()
      } else {
        flightFrameRef.current = requestAnimationFrame(launchFlight)
      }
    } else {
      // Coming from macro overview: launch pure GPU camera dive immediately with zero frame-0 DOM mount.
      setFocused(nodeId, false)
      launchFlight()
    }
  }, [positions, computeCircleZoom, setFocused, setCenter, closeExpandedNote, updateVisibleInteriors, cancelWheelZoom])

  const handleEnterCircle = useCallback((node: KnowledgeNode, _region: Region) => {
    flyToCircle(node.id, 520)
  }, [flyToCircle])

  const handleFocusNodeById = useCallback((nodeId: string) => {
    closeExpandedNote(true)
    if (!positions.has(nodeId)) {
      setRegionFilter('all')
    }
    flyToCircle(nodeId, 520)
  }, [positions, flyToCircle, closeExpandedNote])

  const handleSelectNote = useCallback((node: KnowledgeNode, _region: Region, noteId: string | null) => {
    if (noteId) {
      window.clearTimeout(closeNoteTimer.current)
      setExpandedNote({ nodeId: node.id, noteId, closing: false })
      if (focusedRef.current !== node.id) {
        flyToCircle(node.id, 420)
      }
    } else {
      closeExpandedNote()
    }
  }, [flyToCircle, closeExpandedNote])

  const handleReturnOverview = useCallback(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    flyingRef.current = false
    window.clearTimeout(flightFallbackTimer.current)
    cancelWheelZoom()
    closeExpandedNote(true)
    inCircleRef.current = false
    setInCircleMode(false)
    isZoomedInRef.current = false
    setIsZoomedIn(false)
    setAutoPlaySignal(null)
    setLiveLessonJob(null)
    setRetryRequest({ nodeId: '', seq: 0 })
    setElapsedSec(0)
    updateVisibleInteriors(new Set())
    setFocused(null)
    requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: reduced ? 0 : 420 })
    })
  }, [fitView, setFocused, closeExpandedNote, updateVisibleInteriors, cancelWheelZoom])

  const handleFit = useCallback(() => {
    flyingRef.current = false
    window.clearTimeout(flightFallbackTimer.current)
    cancelWheelZoom()
    closeExpandedNote(true)
    inCircleRef.current = false
    setInCircleMode(false)
    isZoomedInRef.current = false
    setIsZoomedIn(false)
    setAutoPlaySignal(null)
    setLiveLessonJob(null)
    setRetryRequest({ nodeId: '', seq: 0 })
    setElapsedSec(0)
    updateVisibleInteriors(new Set())
    setFocused(null)
    requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: 260 })
    })
  }, [fitView, setFocused, closeExpandedNote, updateVisibleInteriors, cancelWheelZoom])

  useEffect(() => {
    cancelWheelZoom()
    setRegionFilter('all')
    setHoveredId(null)
    closeExpandedNote(true)
    inCircleRef.current = false
    setInCircleMode(false)
    isZoomedInRef.current = false
    setIsZoomedIn(false)
    setAutoPlaySignal(null)
    setLiveLessonJob(null)
    setRetryRequest({ nodeId: '', seq: 0 })
    setElapsedSec(0)
    updateVisibleInteriors(new Set())
    focusedRef.current = null
    setFocusedNodeId(null)
    onFocusNodeRef.current(null, null)
  }, [project.id, closeExpandedNote, updateVisibleInteriors, cancelWheelZoom])

  useEffect(() => {
    // Skip redundant animated fitView on initial mount (ReactFlow's own fitView handles frame 1 instantly).
    if (!mountedLayoutRef.current) {
      mountedLayoutRef.current = true
      return
    }
    if (focusRequest && focusRequest.seq !== lastFocusSeq.current) return
    handleFit()
  }, [project.id, direction, regionFilter, handleFit, focusRequest])

  // Respond to sidebar node selection by flying the camera into that circle.
  useEffect(() => {
    if (!focusRequest || focusRequest.seq === lastFocusSeq.current) return
    if (!positions.has(focusRequest.nodeId)) {
      setRegionFilter('all')
      return
    }
    lastFocusSeq.current = focusRequest.seq
    flyToCircle(focusRequest.nodeId, 520)
  }, [focusRequest, positions, flyToCircle])

  const currentIndex = useMemo(
    () => (focusedNodeId ? orderedEntries.findIndex(item => item.node.id === focusedNodeId) : -1),
    [focusedNodeId, orderedEntries],
  )
  const prevEntry = currentIndex > 0 ? orderedEntries[currentIndex - 1] : null
  const nextEntry = currentIndex >= 0 && currentIndex < orderedEntries.length - 1
    ? orderedEntries[currentIndex + 1]
    : null

  // Keyboard navigation: Left/Right to glide between nodes while inside, Escape to step back out.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || !inCircleRef.current) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return

      if (event.key === 'Escape') {
        event.preventDefault()
        if (expandedNoteRef.current && !expandedNoteRef.current.closing) {
          closeExpandedNote()
        } else {
          handleReturnOverview()
        }
        return
      }
      if (event.key === 'ArrowLeft' && prevEntry) {
        event.preventDefault()
        flyToCircle(prevEntry.node.id, 520)
      } else if (event.key === 'ArrowRight' && nextEntry) {
        event.preventDefault()
        flyToCircle(nextEntry.node.id, 520)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeExpandedNote, handleReturnOverview, prevEntry, nextEntry, flyToCircle])

  // Hidden Create-style "Hold [W] to Ponder" easter egg: only reveals while holding W on a hovered node.
  useEffect(() => {
    if (inCircleMode || !hoveredId) {
      if (ponderHoldFrameRef.current !== undefined) {
        cancelAnimationFrame(ponderHoldFrameRef.current)
        ponderHoldFrameRef.current = undefined
      }
      setPonderHoldingId(null)
      setPonderCharge(0)
      return
    }

    let holding = false

    function cancelCharge() {
      holding = false
      if (ponderHoldFrameRef.current !== undefined) {
        cancelAnimationFrame(ponderHoldFrameRef.current)
        ponderHoldFrameRef.current = undefined
      }
      setPonderHoldingId(null)
      setPonderCharge(0)
    }

    function isWKey(event: KeyboardEvent) {
      return event.code === 'KeyW' || event.key.toLowerCase() === 'w'
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (!isWKey(event)) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      const targetId = hoveredRef.current
      if (!targetId || inCircleRef.current || holding) return

      event.preventDefault()
      holding = true
      setPonderHoldingId(targetId)
      const started = performance.now()
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (reduced) {
        cancelCharge()
        flyToCircle(targetId, 0, true)
        return
      }

      setPonderCharge(0.04)
      const tick = (now: number) => {
        if (!holding || hoveredRef.current !== targetId || inCircleRef.current) {
          cancelCharge()
          return
        }
        const frac = Math.min(1, (now - started) / PONDER_HOLD_MS)
        setPonderCharge(frac)
        if (frac >= 1) {
          cancelCharge()
          flyToCircle(targetId, 460, true)
          return
        }
        ponderHoldFrameRef.current = requestAnimationFrame(tick)
      }
      ponderHoldFrameRef.current = requestAnimationFrame(tick)
    }

    function onKeyUp(event: KeyboardEvent) {
      if (isWKey(event)) cancelCharge()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', cancelCharge)
    return () => {
      cancelCharge()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', cancelCharge)
    }
  }, [inCircleMode, hoveredId, flyToCircle])

  const syncViewportFocus = useCallback((viewport: Viewport, forceSync = false) => {
    // Keep programmatic camera flights 100% free of per-frame JS/style/React work.
    if (flyingRef.current && !forceSync) return

    const shouldBeInCircle = inCircleRef.current
      ? viewport.zoom >= ZOOM_EXIT_DETAIL
      : viewport.zoom >= ZOOM_ENTER_DETAIL

    if (shouldBeInCircle !== inCircleRef.current) {
      inCircleRef.current = shouldBeInCircle
      setInCircleMode(shouldBeInCircle)
      if (shouldBeInCircle) {
        setHoveredId(null)
      } else {
        isZoomedInRef.current = false
        setIsZoomedIn(false)
        setAutoPlaySignal(null)
        closeExpandedNote(true)
        updateVisibleInteriors(new Set())
        setFocused(null)
        return
      }
    }

    if (!shouldBeInCircle) return
    const zoomedEnough = viewport.zoom >= computeCircleZoom() * 0.72
    if (zoomedEnough !== isZoomedInRef.current) {
      isZoomedInRef.current = zoomedEnough
      setIsZoomedIn(zoomedEnough)
    }
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return

    // Compute visible viewport bounds in flow coordinates (with 260px screen prefetch margin).
    const padFlow = 260 / viewport.zoom
    const minX = -viewport.x / viewport.zoom - padFlow
    const maxX = (rect.width - viewport.x) / viewport.zoom + padFlow
    const minY = -viewport.y / viewport.zoom - padFlow
    const maxY = (rect.height - viewport.y) / viewport.zoom + padFlow

    const centerFlowX = (rect.width / 2 - viewport.x) / viewport.zoom
    const centerFlowY = (rect.height / 2 - viewport.y) / viewport.zoom

    const openNote = expandedNoteRef.current
    if (openNote && !openNote.closing) {
      const openPos = positions.get(openNote.nodeId)
      if (openPos) {
        const distFromOpen = Math.hypot(
          openPos.x + NODE_WIDTH / 2 - centerFlowX,
          openPos.y + CIRCLE_DIAMETER / 2 - centerFlowY,
        )
        if (distFromOpen > CIRCLE_DIAMETER * 0.88) {
          closeExpandedNote()
        }
      }
    }

    const nextVisible = new Set<string>()
    if (openNote) nextVisible.add(openNote.nodeId)

    let bestId: string | null = null
    let bestDist = CIRCLE_DIAMETER * 0.92
    for (const [id, pos] of positions) {
      const cx = pos.x + NODE_WIDTH / 2
      const cy = pos.y + CIRCLE_DIAMETER / 2
      if (
        pos.x + NODE_WIDTH >= minX &&
        pos.x <= maxX &&
        pos.y + CIRCLE_DIAMETER >= minY &&
        pos.y <= maxY
      ) {
        nextVisible.add(id)
      }
      const dist = Math.hypot(cx - centerFlowX, cy - centerFlowY)
      if (dist < bestDist) {
        bestDist = dist
        bestId = id
      }
    }

    if (bestId) nextVisible.add(bestId)
    updateVisibleInteriors(nextVisible)

    if (bestId && bestId !== focusedRef.current) {
      if (expandedNoteRef.current && expandedNoteRef.current.nodeId !== bestId) {
        closeExpandedNote()
      }
      // Defer parent breadcrumb & progress POST until drag/move settles so roaming stays 60fps.
      setFocused(bestId, false)
    }
  }, [positions, computeCircleZoom, setFocused, closeExpandedNote, updateVisibleInteriors])

  const handleMoveEnd = useCallback((viewport: Viewport) => {
    flyingRef.current = false
    window.clearTimeout(flightFallbackTimer.current)
    syncViewportFocus(viewport, true)
    commitFocusToParent(inCircleRef.current ? focusedRef.current : null)
  }, [syncViewportFocus, commitFocusToParent])

  // Smooth exponentially-damped 2x cursor-anchored wheel zoom (respects .nowheel scrollable panels).
  useEffect(() => {
    const el = surfaceRef.current
    if (!el) return

    const stepZoom = (now: number) => {
      const anim = wheelAnimRef.current
      if (!anim.active) {
        anim.rafId = undefined
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - anim.lastTime) / 1000))
      anim.lastTime = now

      const vp = getViewport()
      const logCur = Math.log(vp.zoom)
      const logDst = Math.log(anim.targetZoom)
      const diff = logDst - logCur
      const done = Math.abs(diff) < 0.0012
      const alpha = 1 - Math.exp(-WHEEL_ZOOM_DAMPING * dt)
      const nextZoom = done ? anim.targetZoom : Math.exp(logCur + diff * alpha)
      const ratio = nextZoom / vp.zoom
      const nextViewport: Viewport = {
        x: anim.anchorX - (anim.anchorX - vp.x) * ratio,
        y: anim.anchorY - (anim.anchorY - vp.y) * ratio,
        zoom: nextZoom,
      }
      void setViewport(nextViewport, { duration: 0 })
      syncViewportFocus(nextViewport, done)

      if (done) {
        anim.active = false
        anim.rafId = undefined
        commitFocusToParent(inCircleRef.current ? focusedRef.current : null)
        return
      }
      anim.rafId = requestAnimationFrame(stepZoom)
    }

    function onWheel(event: WheelEvent) {
      const target = event.target as HTMLElement | null
      if (target?.closest('.nowheel, .react-flow__controls, .react-flow__minimap, [data-atlas-toolbar]')) {
        return
      }
      event.preventDefault()
      flyingRef.current = false
      window.clearTimeout(flightFallbackTimer.current)

      const rect = el!.getBoundingClientRect()
      const mx = event.clientX - rect.left
      const my = event.clientY - rect.top
      const vp = getViewport()
      const unitFactor = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002
      const pinchFactor = event.ctrlKey ? 10 : 1
      const delta = -event.deltaY * unitFactor * pinchFactor * WHEEL_ZOOM_MULTIPLIER
      if (delta === 0) return

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        cancelWheelZoom()
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, vp.zoom * Math.pow(2, delta)))
        if (nextZoom === vp.zoom) return
        const ratio = nextZoom / vp.zoom
        const nextViewport: Viewport = {
          x: mx - (mx - vp.x) * ratio,
          y: my - (my - vp.y) * ratio,
          zoom: nextZoom,
        }
        void setViewport(nextViewport, { duration: 0 })
        syncViewportFocus(nextViewport, true)
        commitFocusToParent(inCircleRef.current ? focusedRef.current : null)
        return
      }

      const anim = wheelAnimRef.current
      const baseZoom = anim.active ? anim.targetZoom : vp.zoom
      const nextTarget = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, baseZoom * Math.pow(2, delta)))
      if (nextTarget === baseZoom && !anim.active) return

      anim.targetZoom = nextTarget
      anim.anchorX = mx
      anim.anchorY = my
      if (!anim.active) {
        anim.active = true
        anim.lastTime = performance.now()
        anim.rafId = requestAnimationFrame(stepZoom)
      }
    }

    function onPointerDown() {
      if (wheelAnimRef.current.active) cancelWheelZoom()
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onPointerDown, { passive: true })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onPointerDown)
      cancelWheelZoom()
    }
  }, [getViewport, setViewport, syncViewportFocus, commitFocusToParent, cancelWheelZoom])

  const highlightId = hoveredId ?? focusedNodeId

  const connectedToFocus = useMemo(() => {
    const set = new Set<string>()
    if (!highlightId) return set
    set.add(highlightId)
    for (const edge of activeEdges) {
      if (edge.source === highlightId) set.add(edge.target)
      if (edge.target === highlightId) set.add(edge.source)
    }
    return set
  }, [highlightId, activeEdges])

  const activeJobTargetId = (inCircleMode && isZoomedIn && focusedNodeId)
    ? focusedNodeId
    : (expandedNote && !expandedNote.closing ? expandedNote.nodeId : null)
  const activeJobNode = activeJobTargetId ? entryById.get(activeJobTargetId)?.node ?? null : null
  const needsLiveLesson = Boolean(
    project.format === 'custom'
    && modelConfigured
    && activeJobNode
    && !activeJobNode.lesson
    && activeJobNode.blocks.length === 0,
  )

  useEffect(() => {
    if (!needsLiveLesson || !activeJobTargetId) {
      setLiveLessonJob(prev => {
        if (!prev) return null
        const node = entryByIdRef.current.get(prev.nodeId)?.node
        return node?.lesson || prev.nodeId !== activeJobTargetId ? null : prev
      })
      return
    }

    const targetId = activeJobTargetId
    const isExplicitRetry = retryRequest.nodeId === targetId && retryRequest.seq > 0
    const startedAt = Date.now()
    setElapsedSec(0)
    setLiveLessonJob(prev => (
      !isExplicitRetry && prev?.nodeId === targetId && prev.job.state !== 'failed'
        ? prev
        : { nodeId: targetId, job: { state: 'queued', error: null }, startedAt }
    ))

    const controller = new AbortController()
    let timer: number | undefined

    function fail(cause: unknown) {
      if (controller.signal.aborted) return
      setLiveLessonJob(prev => ({
        nodeId: targetId,
        job: { state: 'failed', error: errorText(cause) },
        startedAt: prev?.nodeId === targetId ? prev.startedAt : startedAt,
      }))
    }

    function finish(next: LessonJob) {
      if (next.project) {
        onLessonCreatedRef.current?.(next.project, targetId)
        setLiveLessonJob(prev => (prev?.nodeId === targetId ? null : prev))
        return
      }
      void api.lessonJob(project.id, targetId, controller.signal).then(latest => {
        if (controller.signal.aborted) return
        if (latest.project) {
          onLessonCreatedRef.current?.(latest.project, targetId)
          setLiveLessonJob(prev => (prev?.nodeId === targetId ? null : prev))
          return
        }
        void api.project(project.id).then(full => {
          if (controller.signal.aborted) return
          onLessonCreatedRef.current?.(full, targetId)
          setLiveLessonJob(prev => (prev?.nodeId === targetId ? null : prev))
        }).catch(fail)
      }).catch(fail)
    }

    function update(next: LessonJob) {
      if (controller.signal.aborted) return
      if (next.state === 'ready') {
        finish(next)
        return
      }
      setLiveLessonJob(prev => ({
        nodeId: targetId,
        job: next,
        startedAt: prev?.nodeId === targetId && !isExplicitRetry ? prev.startedAt : startedAt,
      }))
      if (next.state === 'queued' || next.state === 'running') {
        timer = window.setTimeout(() => {
          void api.lessonJob(project.id, targetId, controller.signal).then(update).catch(fail)
        }, 1500)
      }
    }

    void api.requestLesson(project.id, targetId, isExplicitRetry).then(update).catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [project.id, activeJobTargetId, needsLiveLesson, retryRequest])

  const liveJobNodeId = liveLessonJob?.nodeId
  const liveJobState = liveLessonJob?.job.state
  const liveJobStartedAt = liveLessonJob?.startedAt
  useEffect(() => {
    if (!liveJobNodeId || !liveJobStartedAt || (liveJobState !== 'queued' && liveJobState !== 'running')) {
      return
    }
    const updateElapsed = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - liveJobStartedAt) / 1000)))
    updateElapsed()
    const timer = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(timer)
  }, [liveJobNodeId, liveJobState, liveJobStartedAt])

  const handleRetryLesson = useCallback((nodeId: string) => {
    setRetryRequest(prev => ({ nodeId, seq: prev.nodeId === nodeId ? prev.seq + 1 : 1 }))
  }, [])

  const runtimeContextValue = useMemo<AtlasRuntimeState>(
    () => ({
      project,
      inCircleMode,
      isZoomedIn,
      hoveredId: inCircleMode ? null : hoveredId,
      focusedNodeId,
      expandedNote,
      autoPlaySignal,
      visibleInteriorIds,
      connected: connectedToFocus,
      liveLessonJob,
      elapsedSec,
      onRetryLesson: handleRetryLesson,
      onReturnOverview: handleReturnOverview,
    }),
    [
      project, inCircleMode, isZoomedIn, hoveredId, focusedNodeId, expandedNote,
      autoPlaySignal, visibleInteriorIds, connectedToFocus, liveLessonJob, elapsedSec,
      handleRetryLesson, handleReturnOverview,
    ],
  )

  const nodes: Node<TechNodeData>[] = useMemo(() => {
    const list: Node<TechNodeData>[] = []
    includedRegions.forEach(region => {
      const regionIndex = project.regions.findIndex(r => r.id === region.id)
      region.nodes.forEach(node => {
        const position = positions.get(node.id) ?? { x: 0, y: 0 }
        list.push({
          id: node.id,
          type: 'techNode',
          position,
          zIndex: 1,
          sourcePosition: direction === 'LR' ? Position.Right : Position.Bottom,
          targetPosition: direction === 'LR' ? Position.Left : Position.Top,
          data: {
            projectFormat: project.format,
            modelConfigured,
            node,
            region,
            regionIndex,
            direction,
            onHoverStart: handleHoverStart,
            onHoverEnd: handleHoverEnd,
            onEnterCircle: handleEnterCircle,
            onFocusNodeById: handleFocusNodeById,
            onSelectNote: handleSelectNote,
            onAskNode,
            onSource,
            onProgress,
            onLessonCreated,
          },
        })
      })
    })
    return list
  }, [
    includedRegions, project.regions, project.format, modelConfigured, positions, direction,
    handleHoverStart, handleHoverEnd, handleEnterCircle, handleFocusNodeById,
    handleSelectNote, onAskNode, onSource, onProgress, onLessonCreated,
  ])

  const edges: Edge[] = useMemo(
    () =>
      activeEdges.map(edge => {
        const isRelated = Boolean(highlightId && (edge.source === highlightId || edge.target === highlightId))
        const isDimmed = Boolean(!inCircleMode && hoveredId && !isRelated)
        return {
          id: `${edge.source}->${edge.target}`,
          source: edge.source,
          target: edge.target,
          sourceHandle: direction === 'TB' ? 'bottom' : undefined,
          targetHandle: direction === 'TB' ? 'top' : undefined,
          type: 'smoothstep',
          interactionWidth: 0,
          animated: !inCircleMode && isRelated,
          label: !inCircleMode && isRelated ? edge.label : undefined,
          labelStyle: { fontSize: 38, fill: 'var(--foreground)', fontWeight: 600 },
          labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.92 },
          style: {
            stroke: isRelated ? 'var(--primary)' : 'var(--muted-foreground)',
            strokeWidth: inCircleMode ? (isRelated ? 4 : 2.5) : (isRelated ? 14 : 8),
            strokeOpacity: inCircleMode
              ? (isRelated ? 0.42 : 0.16)
              : (isRelated ? 0.92 : isDimmed ? 0.14 : 0.42),
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: inCircleMode ? 14 : 22,
            height: inCircleMode ? 14 : 22,
            color: isRelated ? 'var(--primary)' : 'var(--muted-foreground)',
          },
        }
      }),
    [activeEdges, highlightId, hoveredId, direction, inCircleMode],
  )

  return (
    <div
      ref={surfaceRef}
      className="terra-overview-atlas relative h-full w-full flex-1 bg-muted/25 dark:bg-background"
      data-circle-mode={inCircleMode || undefined}
    >
      {/* Top toolbar */}
      <div data-atlas-toolbar className="pointer-events-none absolute inset-x-4 top-4 z-10 flex flex-wrap items-center justify-between gap-2">
        <Card className="pointer-events-auto flex-row flex-wrap items-center gap-1 p-1 shadow-xs">
          <ToggleGroup
            type="single"
            size="sm"
            value={regionFilter}
            onValueChange={val => { if (val) setRegionFilter(val) }}
            className="flex-wrap"
          >
            <ToggleGroupItem value="all" className="text-xs">全部</ToggleGroupItem>
            {project.regions.map((region, idx) => (
              <ToggleGroupItem key={region.id} value={region.id} className="gap-1.5 text-xs">
                <Badge className={cn('size-2 rounded-full p-0', regionTone(idx).dot)} />
                {region.title}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Card>

        <Card className="pointer-events-auto flex-row items-center gap-1 p-1 shadow-xs">
          <ToggleGroup
            type="single"
            size="sm"
            value={direction}
            onValueChange={val => { if (val === 'LR' || val === 'TB') setDirection(val) }}
          >
            <ToggleGroupItem value="LR" className="text-xs">横向</ToggleGroupItem>
            <ToggleGroupItem value="TB" className="text-xs">纵向</ToggleGroupItem>
          </ToggleGroup>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="回到全景" title="回到全景" onClick={handleFit}>
            <Maximize2 className="size-3.5" />
          </Button>
        </Card>
      </div>

      {/* Left / Right edge glide buttons while inside a node circle */}
      {inCircleMode && prevEntry && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`切换到上一个节点：${prevEntry.node.title}`}
          title={`上一个：${prevEntry.node.title}`}
          onClick={() => flyToCircle(prevEntry.node.id, 460)}
          className="absolute top-1/2 left-4 z-20 hidden size-10 -translate-y-1/2 rounded-full bg-background/95 shadow-md sm:inline-flex"
        >
          <ChevronLeft className="size-5" />
        </Button>
      )}
      {inCircleMode && nextEntry && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`切换到下一个节点：${nextEntry.node.title}`}
          title={`下一个：${nextEntry.node.title}`}
          onClick={() => flyToCircle(nextEntry.node.id, 460)}
          className="absolute top-1/2 right-4 z-20 hidden size-10 -translate-y-1/2 rounded-full bg-background/95 shadow-md sm:inline-flex"
        >
          <ChevronRight className="size-5" />
        </Button>
      )}

      {/* Hidden Create-style "Hold W to Ponder" easter egg HUD (only visible while holding W) */}
      {!inCircleMode && ponderHoldingId && entryById.get(ponderHoldingId) && (
        <div className="pointer-events-none absolute inset-x-4 bottom-5 z-20 flex justify-center">
          <Card className="min-w-[260px] gap-2 border-sky-500/45 bg-card/95 px-4 py-2.5 text-card-foreground shadow-lg">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-sky-500/55 bg-sky-500/15 px-1.5 font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300">
                  W
                </kbd>
                <span>
                  正在思索「<strong className="text-sky-700 dark:text-sky-300">{entryById.get(ponderHoldingId)?.node.title}</strong>」
                </span>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {Math.round(ponderCharge * 100)}%
              </span>
            </div>
            <Progress
              value={Math.max(4, Math.round(ponderCharge * 100))}
              aria-label="思索蓄力进度"
              className="h-2 bg-muted [&_[data-slot=progress-indicator]]:bg-sky-500 [&_[data-slot=progress-indicator]]:transition-none dark:[&_[data-slot=progress-indicator]]:bg-sky-400"
            />
          </Card>
        </div>
      )}

      {/* Bottom map-roaming HUD when zoomed into circle mode */}
      {inCircleMode && (
        <div className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex justify-center">
          <Card className="pointer-events-auto flex-row items-center gap-1.5 bg-background/95 px-2 py-1.5 shadow-lg">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={!prevEntry}
              onClick={() => prevEntry && flyToCircle(prevEntry.node.id, 520)}
            >
              <ChevronLeft className="size-3.5" />
              <span className="hidden max-w-[90px] truncate sm:inline">
                {prevEntry ? prevEntry.node.title : '起点'}
              </span>
            </Button>

            <Badge variant="secondary" className="h-6 max-w-[160px] truncate px-2.5 text-xs font-medium">
              {focusedNodeId ? entryById.get(focusedNodeId)?.node.title ?? '漫游中' : '漫游中'}
              {currentIndex >= 0 && (
                <span className="ml-1.5 font-mono text-[10px] opacity-70">
                  {currentIndex + 1}/{orderedEntries.length}
                </span>
              )}
            </Badge>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={!nextEntry}
              onClick={() => nextEntry && flyToCircle(nextEntry.node.id, 520)}
            >
              <span className="hidden max-w-[90px] truncate sm:inline">
                {nextEntry ? nextEntry.node.title : '终点'}
              </span>
              <ChevronRight className="size-3.5" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-1 h-7 gap-1 px-2.5 text-xs"
              onClick={handleReturnOverview}
            >
              <Compass className="size-3.5" />
              全景
            </Button>
          </Card>
        </div>
      )}

      <AtlasRuntimeContext.Provider value={runtimeContextValue}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={techNodeTypes}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          panOnDrag
          zoomOnScroll={false}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          onMove={(_, viewport) => syncViewportFocus(viewport)}
          onMoveEnd={(_, viewport) => handleMoveEnd(viewport)}
          onPaneClick={() => {
            if (expandedNoteRef.current) closeExpandedNote()
          }}
        >
          <Background variant={BackgroundVariant.Dots} gap={96} size={4} color="var(--atlas-dot)" />
          <Controls position="bottom-left" showInteractive={false} />
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeBorderRadius={999}
            nodeColor={item => {
              const data = item.data as TechNodeData | undefined
              return typeof data?.regionIndex === 'number' ? regionTone(data.regionIndex).stroke : 'var(--muted-foreground)'
            }}
            maskColor="var(--atlas-minimap-mask)"
            style={{ width: 132, height: 88 }}
            className="hidden rounded-lg border border-border shadow-xs md:block"
          />
        </ReactFlow>
      </AtlasRuntimeContext.Provider>
    </div>
  )
}

export function OverviewAtlas(props: OverviewAtlasProps) {
  return (
    <ReactFlowProvider>
      <OverviewAtlasInner {...props} />
    </ReactFlowProvider>
  )
}
