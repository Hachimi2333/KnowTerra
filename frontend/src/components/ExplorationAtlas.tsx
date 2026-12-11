import {
  BaseEdge, Controls, getBezierPath, Handle, MiniMap, Position, ReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps, type ReactFlowInstance, type Viewport,
} from '@xyflow/react'
import { ArrowLeft, ArrowRight, ChevronDown, Compass, Route } from 'lucide-react'
import { createContext, Fragment, memo, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Progress } from '@/components/ui/progress'
import { api, errorText, type ChapterOrchestrateStatus, type ExplorationMap, type KnowledgeNode,
  type Project, type Region } from '@/lib/api'

import { assignAtlasBiomes, atlasBiomes, atlasBiomeVariables, type AtlasBiome } from '@/lib/atlas-biomes'

type SiteSpotlight = 'focus' | 'neighbor' | 'dimmed'
interface SpotlightState {
  focusId: string | null
  connectedIds: Set<string>
  connectedEdgeIds: Set<string>
}
const emptySpotlight: SpotlightState = { focusId: null, connectedIds: new Set(), connectedEdgeIds: new Set() }
const SpotlightContext = createContext<SpotlightState>(emptySpotlight)
type Status = 'unseen' | 'active' | 'explored' | 'complete'
interface ProgressGain {
  explored: boolean
  mastered: boolean
}
interface MapFeedback {
  id: number
  gains: Map<string, ProgressGain>
}
interface PreviewStop {
  id: string
  title: string
  status: Status
  terrain: boolean
  pulse?: number
  open: () => void
}

type Site = Node<{
  title: string
  detail: string
  status: Status
  count: string
  next: boolean
  terrain: boolean
  biome: AtlasBiome
  weakCount: number
  spotlight?: SiteSpotlight
  onHover: (id: string | null) => void
  onKeyboardFocus: (id: string | null) => void
  guide?: string
  preview?: PreviewStop[]
  previewTotal?: number
  pulse?: number
  open: () => void
}>

const terrainPaths: Record<AtlasBiome, string> = {
  anemo: 'M23 77 Q28 59 64 52 Q82 48 106 24 Q125 7 151 27 Q171 39 201 40 Q233 42 250 65 Q278 87 266 108 Q255 131 222 135 Q194 166 155 155 Q121 178 86 156 Q46 158 36 131 Q12 111 23 77Z',
  geo: 'M22 76 L56 46 L80 48 L115 21 L155 18 L181 38 L218 41 L245 59 L267 91 L257 122 L225 132 L206 157 L161 161 L125 150 L91 169 L61 152 L35 127 L19 107Z',
  electro: 'M15 91 L45 66 L60 44 L88 50 L120 22 L149 29 L163 16 L190 39 L220 33 L239 62 L268 73 L257 95 L275 117 L231 134 L217 157 L175 153 L141 170 L119 150 L86 164 L66 139 L35 143 L22 120Z',
  hydro: 'M17 84 Q25 63 61 62 Q88 49 106 28 Q136 9 170 31 Q194 57 217 43 Q228 35 246 52 Q276 75 274 101 Q263 125 234 125 Q215 127 200 153 Q180 166 154 151 Q133 151 109 168 Q74 159 58 137 Q21 132 17 84Z',
  pyro: 'M21 97 L43 64 L67 61 L84 37 L101 46 L132 19 L155 25 L186 48 L208 37 L234 47 L245 72 L267 81 L276 113 L248 119 L218 149 L192 150 L164 168 L134 154 L111 166 L83 139 L55 148 L34 119Z',
  astral: 'M22 85 Q30 57 65 40 Q98 21 132 29 Q161 13 190 34 Q227 39 249 62 Q276 86 266 113 Q253 139 221 146 Q203 174 168 156 Q140 175 106 160 Q69 166 46 141 Q21 122 22 85Z',
}

const stars = (() => {
  let seed = 0x61ca1
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  return Array.from({ length: 140 }, () => ({
    x: random() * 1440, y: random() * 900, radius: .35 + random() * .9, opacity: .18 + random() * .5,
  }))
})()
const polarTicks = Array.from({ length: 48 }, (_, index) => {
  const angle = index * Math.PI / 24
  const near = index % 4 === 0 ? 303 : 310
  return { x1: Math.cos(angle) * near, y1: Math.sin(angle) * near,
    x2: Math.cos(angle) * 319, y2: Math.sin(angle) * 319 }
})

const Observatory = memo(function Observatory() {
  return <div className="terra-observatory" aria-hidden="true">
    <svg className="terra-star-dial" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
      <g transform="translate(720 450)" fill="none" stroke="currentColor">
        <path d="M-560 0H560 M0 -390V390" strokeDasharray="3 8" />
        <circle r="102" strokeDasharray="2 5" />
        <circle r="208" /><circle r="314" /><circle r="330" strokeDasharray="1 7" />
        {polarTicks.map((tick, index) => <line key={index} {...tick} />)}
        <path d="M-6 0H6 M0 -6V6" />
      </g>
      <path d="M32 69V32H69 M1371 32H1408V69 M32 831V868H69 M1371 868H1408V831"
        fill="none" stroke="currentColor" />
    </svg>
    <svg className="terra-stardust" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
      {[stars.slice(0, 105), stars.slice(105)].map((layer, depth) => (
        <g key={depth} className={depth ? 'terra-stars-near' : 'terra-stars-far'}>
          {layer.map((star, index) => <circle key={index} cx={star.x} cy={star.y}
            r={star.radius * (depth ? 1.12 : .65)} opacity={star.opacity} />)}
        </g>
      ))}
    </svg>
  </div>
})

const SiteNode = memo(function SiteNode({ id, data }: NodeProps<Site>) {
  const spotlight = useContext(SpotlightContext)
  const spotState: SiteSpotlight | undefined = !spotlight.focusId ? undefined
    : id === spotlight.focusId ? 'focus' : spotlight.connectedIds.has(id) ? 'neighbor' : 'dimmed'
  const label = `${data.terrain ? '进入子地图' : '学习'}：${data.title}`
  const gradient = useId()
  const path = terrainPaths[data.biome]
  const biome = atlasBiomes[data.biome]
  return (
    <div className={data.terrain ? 'terra-site-wrapper terra-terrain-node' : 'terra-site-wrapper'}
      data-spotlight={spotState}
      data-biome={data.terrain ? data.biome : undefined}
      style={data.terrain ? atlasBiomeVariables(data.biome) as CSSProperties : undefined}
      onFocus={event => { if (event.target.matches(':focus-visible')) data.onKeyboardFocus(id) }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) data.onKeyboardFocus(null) }}>
      <Button
        type="button"
        variant="ghost"
        aria-label={label}
        aria-description={[data.count, data.next && '推荐下一站', data.weakCount > 0 && `待巩固 ${data.weakCount}`].filter(Boolean).join('，')}
        title={data.terrain ? [data.detail, biome.title, biome.landmark].filter(Boolean).join(' · ') : data.detail}
        onClick={data.open}
        className={data.terrain ? 'terra-site terra-island nodrag nopan pointer-events-auto' : 'terra-site terra-crystal nodrag nopan pointer-events-auto'}
        data-status={data.status}
        data-next={data.next || undefined}
        data-weak={data.weakCount > 0 || undefined}
      >
        <Handle id="top-in" type="target" position={Position.Top} isConnectable={false} className="opacity-0!" />
        <Handle id="left-in" type="target" position={Position.Left} isConnectable={false} className="opacity-0!" />
        <Handle id="right-in" type="target" position={Position.Right} isConnectable={false} className="opacity-0!" />
        {data.terrain && (
          <svg className="terra-land" viewBox="0 0 290 184" aria-hidden="true">
            <defs>
              <linearGradient id={gradient} x1="10%" x2="88%" y1="0%" y2="100%">
                <stop offset="0%" className="terra-coast-stop" />
                <stop offset="52%" className="terra-shelf-stop" />
                <stop offset="100%" className="terra-deep-stop" />
              </linearGradient>
            </defs>
            <path d={path} className="terra-land-mass" style={{ fill: 'url(#' + gradient + ')' }} />
            <path d={path} className="terra-land-outline" />
            <path d={path} className="terra-contour" transform="translate(15 10) scale(.9)" />
            <path d={path} className="terra-contour" transform="translate(31 19) scale(.79)" />
          </svg>
        )}
        {data.pulse !== undefined && <span key={data.pulse} className="terra-unlock-wave" aria-hidden="true" />}
        <span className="terra-site-content">
          {data.terrain ? <span className="terra-totem"><biome.Icon className="size-4" aria-hidden="true" />{biome.title}</span> : <span className="terra-stone" aria-hidden="true" />}
          <span className="terra-site-name wrap-anywhere">{data.title}</span>
          <span className="terra-site-status">{data.count}</span>
          {data.next && <Badge variant="outline" className="terra-next-badge border-sky-400/35 bg-sky-950/70 px-1.5 text-[10px] text-sky-100">
            推荐下一站
          </Badge>}
          {(data.guide || data.weakCount > 0) && <span className="flex flex-wrap justify-center gap-1">
            {data.guide && <Badge variant="outline" className="border-sky-300/25 text-[10px] text-sky-100">{data.guide}</Badge>}
            <WeakBadge count={data.weakCount} />
          </span>}
        </span>
        <Handle id="bottom-out" type="source" position={Position.Bottom} isConnectable={false} className="opacity-0!" />
        <Handle id="left-out" type="source" position={Position.Left} isConnectable={false} className="opacity-0!" />
        <Handle id="right-out" type="source" position={Position.Right} isConnectable={false} className="opacity-0!" />
      </Button>
      {data.preview && data.preview.length > 0 && (
        <div className="terra-preview" aria-label={`${data.title}的知识节点`}>
          {data.preview.map(stop => (
            <Button key={stop.id} size="sm" variant="ghost" title={stop.title}
              className="terra-preview-stop nodrag nopan"
              data-status={stop.status}
              aria-label={`${stop.terrain ? '进入子地图' : '学习'}：${stop.title}`}
              onClick={stop.open}>
              {stop.pulse !== undefined && <span key={stop.pulse} className="terra-unlock-wave" aria-hidden="true" />}
              <span className="terra-stone" aria-hidden="true" />
              <span className="truncate">{stop.title}</span>
            </Button>
          ))}
          {data.previewTotal !== undefined && data.previewTotal > data.preview.length && (
            <Button size="sm" variant="ghost" className="terra-preview-stop nodrag nopan" onClick={data.open}>
              查看其余 {data.previewTotal - data.preview.length} 项
            </Button>
          )}
        </div>
      )}
    </div>
  )
})

type LeyLineEdge = Edge<{ pulse?: number; spotlight?: 'active' | 'dimmed'; recommended?: boolean }>

const LeyLine = memo(function LeyLine({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<LeyLineEdge>) {
  const spotlight = useContext(SpotlightContext)
  const spotState = !spotlight.focusId ? undefined : spotlight.connectedEdgeIds.has(id) ? 'active' : 'dimmed'
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  return <g className="terra-leyline-route" data-spotlight={spotState} data-recommended={data?.recommended || undefined}>
    <BaseEdge id={id} path={path} className="terra-leyline" />
    <path d={path} className="terra-leyline-signal" aria-hidden="true" />
    {data?.pulse !== undefined && (
      <path key={data.pulse} d={path} pathLength={100} className="terra-unlock-signal" aria-hidden="true" />
    )}
  </g>
})

const nodeTypes = { site: SiteNode }
const edgeTypes = { leyline: LeyLine }
const atlasFit = { padding: 0.23, maxZoom: 1.12 }

type AtlasEntry = { node: KnowledgeNode; region: Region }

interface MapScope {
  ids: string[]
  overviewIds: string[]
  visibleIds: string[]
}

const guideLabels = { domain: '本洲导览', chapter: '本章导览', section: '本节导览' }

function guideLabel(node: KnowledgeNode) {
  return node.level && node.level !== 'leaf' ? guideLabels[node.level] : '本层导览'
}

function studyLabel(progress: Project['progress'][string]) {
  return progress?.mastered ? '已掌握' : progress?.explored ? '已探索' : progress ? '探索中' : '待探索'
}

function WeakBadge({ count }: { count: number }) {
  return count > 0 ? <Badge variant="outline" className="border-amber-400/35 bg-amber-950/45 px-1.5 text-[10px] text-amber-100">
    待巩固 · {count}
  </Badge> : null
}

function mapScopes(root: ExplorationMap, entries: Map<string, AtlasEntry>) {
  const scopes = new Map<string, MapScope>()
  function collect(map: ExplorationMap): MapScope {
    const direct = map.node_ids.filter(id => entries.has(id))
    const ids = [...new Set([...direct, ...map.children.flatMap(child => collect(child).ids)])]
    const parentIds = new Set(ids.map(id => entries.get(id)?.node.parent_id))
    const overviewIds = direct.filter(id => {
      const node = entries.get(id)!.node
      if (node.level && node.level !== 'leaf') return true
      // A legacy map can identify its overview by title even before it has hierarchy metadata.
      return map.children.length > 0 && node.title.trim() === map.title.trim()
        && (parentIds.has(id) || !node.parent_id)
    })
    const scope = {
      ids, overviewIds,
      visibleIds: map.children.length ? direct.filter(id => !overviewIds.includes(id)) : direct,
    }
    scopes.set(map.id, scope)
    return scope
  }
  collect(root)
  return scopes
}

function chapterScope(
  map: ExplorationMap, scope: MapScope, project: Project, entries: Map<string, AtlasEntry>, isRoot: boolean,
) {
  if (project.format !== 'custom') return null
  const chapter = scope.overviewIds.find(id => entries.get(id)?.node.level === 'chapter')
  if (chapter) {
    const children = new Map<string, KnowledgeNode[]>()
    for (const { node } of entries.values()) {
      if (!node.parent_id) continue
      const siblings = children.get(node.parent_id) ?? []
      siblings.push(node)
      children.set(node.parent_id, siblings)
    }
    const descendants: KnowledgeNode[] = []
    const pending = [...(children.get(chapter) ?? [])]
    for (const node of pending) {
      descendants.push(node)
      pending.push(...(children.get(node.id) ?? []))
    }
    if (descendants.length) return { id: chapter, nodes: descendants }
  }
  const ids = new Set(scope.ids)
  const region = project.regions.find(region => region.id === map.id)
    ?? (isRoot ? undefined : project.regions.find(region =>
      ids.size === region.nodes.length && region.nodes.every(node => ids.has(node.id))))
  return region ? { id: region.id, nodes: region.nodes } : null
}

function ChapterPreparation({ projectId, chapterId, needsLessons }: {
  projectId: string; chapterId: string; needsLessons: boolean
}) {
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<ChapterOrchestrateStatus | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const shouldCheck = needsLessons || attempt > 0
  useEffect(() => {
    if (!shouldCheck) return
    const controller = new AbortController()
    let timer: number | undefined

    async function poll() {
      const next = await api.chapterOrchestrateStatus(projectId, chapterId, controller.signal)
      if (controller.signal.aborted) return
      setStatus(next)
      setSubmitting(false)
      if (next.summary.running + next.summary.queued > 0) {
        timer = window.setTimeout(() => void poll().catch(handleError), 2000)
      }
    }

    function handleError(cause: unknown) {
      if (controller.signal.aborted) return
      setError(errorText(cause))
      setSubmitting(false)
    }

    async function start() {
      if (attempt > 0) await api.orchestrateChapter(projectId, chapterId, controller.signal)
      if (!controller.signal.aborted) await poll()
    }

    void start().catch(handleError)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [projectId, chapterId, shouldCheck, attempt])

  const summary = status?.summary
  const active = Boolean(summary && summary.queued + summary.running > 0)
  const ready = summary?.ready ?? 0
  const total = status?.nodes.length ?? 0
  const complete = Boolean(summary && ready === total)
  if (!needsLessons && !active && !submitting && !attempt) return null

  return <div className="flex flex-wrap items-center gap-2">
    {!complete && <Button size="sm" variant="outline" className="h-7" disabled={submitting || (active && !error)}
      onClick={() => {
        setError('')
        setSubmitting(true)
        setAttempt(current => current + 1)
      }}>{submitting ? '正在提交…' : '预生成本章'}</Button>}
    {summary && (attempt > 0 || active || complete) && <span role="status" className="text-xs text-slate-300">
      本章预生成：{ready}/{total} 就绪{summary.failed > 0 && ` · ${summary.failed} 项待重试`}
    </span>}
    {error && <Alert variant="destructive" className="w-full py-1.5">
      <AlertDescription>{error}</AlertDescription>
    </Alert>}
  </div>
}

function applySemanticZoom(layer: HTMLDivElement | null, zoom: number, reset = false) {
  if (!layer) return
  const progress = Math.max(0, Math.min(1, (zoom - 1.12) / 0.48))
  layer.style.setProperty('--terra-reveal', String(progress * progress * (3 - 2 * progress)))
  if (zoom >= 1.38) layer.dataset.detail = 'true'
  else if (reset || zoom <= 1.29) delete layer.dataset.detail
}

interface ExplorationAtlasProps {
  root: ExplorationMap
  project: Project
  feedbackPaused: boolean
  onOpenNode: (node: KnowledgeNode, region: Region) => void
}

export function ExplorationAtlas({ root, project, feedbackPaused, onOpenNode }: ExplorationAtlasProps) {
  const [path, setPath] = useState([root])
  const current = path[path.length - 1]
  const continentBiomes = useMemo(() => assignAtlasBiomes(project.id, root.children.map(map => map.id)),
    [project.id, root.children])
  const biome = continentBiomes.get(path[1]?.id ?? '') ?? 'astral'

  function enterMaps(...maps: ExplorationMap[]) {
    setPath(previous => {
      const last = previous[previous.length - 1]
      // Ignore pending events from the map that has already been exited.
      if (last.id !== current.id || maps.some(map => previous.some(ancestor => ancestor.id === map.id))) return previous
      return [...previous, ...maps]
    })
  }
  const cameraByMap = useRef(new Map<string, Viewport>())
  const surface = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const flow = useRef<ReactFlowInstance<Site, LeyLineEdge>>(null)
  const breadcrumb = useRef<HTMLDivElement>(null)
  const [hoveredSiteId, setHoveredSiteId] = useState<string | null>(null)
  const [keyboardSiteId, setKeyboardSiteId] = useState<string | null>(null)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let width = element.clientWidth
    const observer = new ResizeObserver(() => {
      if (!element.clientWidth || element.clientWidth === width) return
      width = element.clientWidth
      cameraByMap.current.clear()
      void flow.current?.fitView(atlasFit)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const previousProgress = useRef(project.progress)
  const pendingGains = useRef(new Map<string, ProgressGain>())
  const feedbackSequence = useRef(0)
  const [feedback, setFeedback] = useState<MapFeedback | null>(null)

  useEffect(() => {
    if (previousProgress.current !== project.progress) {
      for (const [id, progress] of Object.entries(project.progress)) {
        const previous = previousProgress.current[id]
        const explored = Boolean(progress?.explored && !previous?.explored)
        const mastered = Boolean(progress?.mastered && !previous?.mastered)
        if (!explored && !mastered) continue
        const pending = pendingGains.current.get(id)
        pendingGains.current.set(id, {
          explored: explored || Boolean(pending?.explored),
          mastered: mastered || Boolean(pending?.mastered),
        })
      }
      previousProgress.current = project.progress
    }
    if (feedbackPaused || !pendingGains.current.size) return
    setFeedback({ id: ++feedbackSequence.current, gains: pendingGains.current })
    pendingGains.current = new Map()
  }, [project.progress, feedbackPaused])

  useEffect(() => {
    if (!feedback) return
    if (window.matchMedia('(pointer: coarse) and (prefers-reduced-motion: no-preference)').matches) {
      navigator.vibrate?.(45)
    }
    const timer = window.setTimeout(() => setFeedback(null), 3600)
    return () => window.clearTimeout(timer)
  }, [feedback])
  useLayoutEffect(() => {
    setHoveredSiteId(null)
    setKeyboardSiteId(null)
    if (breadcrumb.current) breadcrumb.current.scrollLeft = breadcrumb.current.scrollWidth
    applySemanticZoom(surface.current, cameraByMap.current.get(current.id)?.zoom ?? 1, true)
  }, [current.id])
  const entries = useMemo(() => new Map(project.regions.flatMap(region =>
    region.nodes.map(node => [node.id, { node, region }] as const)
  )), [project.regions])
  const scopes = useMemo(() => mapScopes(root, entries), [root, entries])
  const scope = scopes.get(current.id)!
  const ids = scope.ids
  const chapter = useMemo(() => chapterScope(current, scope, project, entries, current.id === root.id),
    [current, scope, project, entries, root.id])
  const seenProgress = useRef(project.progress)
  const [refreshedMetrics, setRefreshedMetrics] = useState<Project | null>(null)
  const hasMetrics = Boolean(project.exploration_summary)
  useEffect(() => {
    if (!hasMetrics || feedbackPaused || seenProgress.current === project.progress) return
    const controller = new AbortController()
    // The shell updates progress immediately; mistakes and aggregate rates need a fresh server snapshot.
    void api.project(project.id, controller.signal).then(snapshot => {
      if (controller.signal.aborted) return
      seenProgress.current = project.progress
      setRefreshedMetrics(snapshot)
    }).catch(() => {})
    return () => controller.abort()
  }, [project.id, project.progress, feedbackPaused, hasMetrics])

  const serverProject = refreshedMetrics ?? project
  const report = seenProgress.current === project.progress ? serverProject.exploration_summary : undefined
  const weakCounts = useMemo(() => new Map(serverProject.regions.flatMap(region =>
    region.nodes.map(node => [node.id, node.weak_count ?? 0] as const)
  )), [serverProject.regions])

  function leafStatus(id: string): Status {
    const progress = project.progress[id]
    return progress?.mastered ? 'complete' : progress?.explored ? 'explored' : progress ? 'active' : 'unseen'
  }

  function mapMetrics(map: ExplorationMap) {
    const { ids, overviewIds } = scopes.get(map.id)!
    const named = overviewIds.find(id => entries.get(id)?.node.title.trim() === map.title.trim())
    const anchor = named ?? overviewIds[0]
    const aggregate = anchor ? report?.by_node?.[anchor] : undefined
    const fallbackIds = anchor && ids.length > 1 ? ids.filter(id => id !== anchor) : ids
    const rates = aggregate ?? (map.id === root.id && !anchor && report ? {
      explored_rate: report.overall_explored_rate, mastered_rate: report.overall_mastered_rate,
    } : null)
    const total = aggregate?.descendant_count ?? fallbackIds.length
    const explored = rates ? Math.round(rates.explored_rate * total)
      : fallbackIds.filter(id => project.progress[id]?.explored).length
    const mastered = rates ? Math.round(rates.mastered_rate * total)
      : fallbackIds.filter(id => project.progress[id]?.mastered).length
    const weakCount = aggregate && anchor ? aggregate.weak_count + (weakCounts.get(anchor) ?? 0)
      : ids.reduce((count, id) => count + (weakCounts.get(id) ?? 0), 0)
    const percent = total ? Math.round(100 * (rates?.explored_rate ?? explored / total)) : 0
    const masteredPercent = total ? Math.round(100 * (rates?.mastered_rate ?? mastered / total)) : 0
    const status: Status = total > 0 && mastered === total ? 'complete'
      : total > 0 && explored === total ? 'explored'
      : explored > 0 || ids.some(id => leafStatus(id) !== 'unseen') ? 'active' : 'unseen'
    return { explored, mastered, total, percent, masteredPercent, weakCount, status, progressIds: fallbackIds }
  }

  const metrics = mapMetrics(current)
  const overviewOnHud = current.children.length ? new Set(scope.overviewIds) : new Set<string>()
  const nextId = ids.find(id => !overviewOnHud.has(id) && !project.progress[id]?.explored)
  const crossLinks = project.cross_links ?? []
  const crossEdges = new Set(crossLinks.map(link => `${link.source}->${link.target}`))
  const scopeIds = new Set(ids)
  const relatedLinks = crossLinks.filter(link => scopeIds.has(link.source) || scopeIds.has(link.target))

  const activeFeedback = feedbackPaused ? null : feedback
  const pulseFor = (leaves: string[]) => leaves.some(id => activeFeedback?.gains.has(id)) ? activeFeedback?.id : undefined
  const progressGain = metrics.progressIds.filter(id => activeFeedback?.gains.get(id)?.explored).length
  const startPercent = progressGain && metrics.total
    ? Math.max(0, metrics.percent - Math.round(progressGain / metrics.total * 100)) : metrics.percent
  const completed = activeFeedback
    ? Array.from(activeFeedback.gains, ([id, gain]) => ({
        title: entries.get(id)?.node.title,
        verb: gain.mastered ? '已掌握' : '已探索',
      })).filter(item => item.title)
    : []
  const { sites, edgeList } = useMemo(() => {
    const owners = new Map<string, string>()
    const nextSites: Site[] = []

    current.children.forEach((map, index) => {
      const id = `map:${map.id}`
      const childScope = scopes.get(map.id)!
      const leaves = childScope.ids
      for (const leaf of leaves) owners.set(leaf, id)
      const childMetrics = mapMetrics(map)
      const ready = leaves.filter(leafId => {
        const lesson = entries.get(leafId)?.node.lesson
        return lesson && lesson.status !== 'partial' && lesson.status !== 'failed'
      }).length
      const childBiome = current.id === root.id ? continentBiomes.get(map.id) ?? biome : biome
      const preview: PreviewStop[] = []
      for (const leaf of childScope.visibleIds) {
        const entry = entries.get(leaf)
        if (entry) preview.push({
          id: leaf, title: entry.node.title, status: leafStatus(leaf), terrain: false, pulse: pulseFor([leaf]),
          open: () => onOpenNode(entry.node, entry.region),
        })
      }
      for (const child of map.children) {
        preview.push({
          id: `map:${child.id}`, title: child.title, status: mapMetrics(child).status, terrain: true,
          pulse: pulseFor(scopes.get(child.id)!.ids),
          open: () => enterMaps(map, child),
        })
      }
      const columns = current.id === root.id && current.children.length >= 5 ? 3 : 2
      nextSites.push({
        id, type: 'site', position: { x: (index % columns) * 324, y: Math.floor(index / columns) * 204 + (index % columns) * 18 },
        data: {
          title: map.title, detail: map.route, terrain: true, biome: childBiome,
          count: ready ? '已就绪 ' + ready + '/' + leaves.length + ' 节 · ' + childMetrics.percent + '% 探索'
            : '共 ' + leaves.length + ' 节 · 待开荒', weakCount: childMetrics.weakCount,
          status: childMetrics.status, pulse: pulseFor(leaves), preview: preview.slice(0, preview.length > 6 ? 5 : 6), previewTotal: preview.length,
          next: Boolean(nextId && leaves.includes(nextId)),
          onHover: setHoveredSiteId, onKeyboardFocus: setKeyboardSiteId,
          open: () => enterMaps(map),
        },
      })
    })

    const leafY = current.children.length ? Math.ceil(current.children.length / 2) * 218 + 42 : 18
    scope.visibleIds.forEach((id, index) => {
      const entry = entries.get(id)
      if (!entry) return
      const progress = project.progress[id]
      owners.set(id, id)
      nextSites.push({
        id, type: 'site', position: { x: (index % 3) * 208, y: leafY + Math.floor(index / 3) * 155 + (index % 3) * 20 },
        data: {
          title: entry.node.title, detail: entry.node.summary, terrain: false, biome,
          status: leafStatus(id), pulse: pulseFor([id]),
          count: studyLabel(progress), weakCount: weakCounts.get(id) ?? 0,
          guide: scope.overviewIds.includes(id) ? guideLabel(entry.node) : undefined,
          next: id === nextId,
          onHover: setHoveredSiteId, onKeyboardFocus: setKeyboardSiteId,
          open: () => onOpenNode(entry.node, entry.region),
        },
      })
    })

    const recommendedSite = nextId ? owners.get(nextId) : undefined
    const siteById = new Map(nextSites.map(site => [site.id, site]))
    const links = new Map<string, LeyLineEdge>()
    for (const edge of project.edges) {
      if (crossEdges.has(`${edge.source}->${edge.target}`)) continue
      const source = owners.get(edge.source)
      const target = owners.get(edge.target)
      if (!source || !target || source === target) continue
      const id = `${source}->${target}`
      const pulse = activeFeedback?.gains.has(edge.source) ? activeFeedback.id : links.get(id)?.data?.pulse
      const start = siteById.get(source)!.position
      const end = siteById.get(target)!.position
      const across = Math.abs(end.x - start.x) > Math.abs(end.y - start.y)
      const rightward = end.x > start.x
      links.set(id, {
        id, type: 'leyline', source, target,
        sourceHandle: across ? (rightward ? 'right-out' : 'left-out') : 'bottom-out',
        targetHandle: across ? (rightward ? 'left-in' : 'right-in') : 'top-in',
        data: { pulse, recommended: target === recommendedSite },
      })
    }
    return { sites: nextSites, edgeList: [...links.values()] }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, root.id, biome, continentBiomes, entries, scopes, scope, project.progress, project.edges, project.cross_links, weakCounts, report, activeFeedback, nextId, onOpenNode])

  const spotlightId = feedbackPaused ? null : hoveredSiteId ?? keyboardSiteId
  const spotlightValue = useMemo<SpotlightState>(() => {
    if (!spotlightId) return emptySpotlight
    const connectedIds = new Set<string>()
    const connectedEdgeIds = new Set<string>()
    for (const link of edgeList) {
      if (link.source === spotlightId || link.target === spotlightId) {
        connectedIds.add(link.source)
        connectedIds.add(link.target)
        connectedEdgeIds.add(link.id)
      }
    }
    return { focusId: spotlightId, connectedIds, connectedEdgeIds }
  }, [spotlightId, edgeList])

  const handleNodeMouseEnter = useCallback((_: unknown, node: Site) => setHoveredSiteId(node.id), [])
  const handleNodeMouseLeave = useCallback(() => setHoveredSiteId(null), [])
  const savedCamera = cameraByMap.current.get(current.id)

  return (
    <div className="terra-world relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" ref={surface}
      data-biome={biome}
      style={atlasBiomeVariables(biome) as CSSProperties}
      data-celebrating={activeFeedback ? true : undefined}
      onPointerLeave={() => {
        setHoveredSiteId(null)
      }}>
      <Observatory />
      <div ref={canvas} className="terra-canvas relative min-h-0 min-w-0 flex-1" onPointerLeave={() => setHoveredSiteId(null)}>
        <SpotlightContext.Provider value={spotlightValue}>
        <ReactFlow
          key={current.id}
          className="dark"
          nodes={sites}
          edges={edgeList}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodeMouseEnter={handleNodeMouseEnter}
          onNodeMouseLeave={handleNodeMouseLeave}
          fitView={!savedCamera}
          defaultViewport={savedCamera}
          fitViewOptions={atlasFit}
          onInit={instance => { flow.current = instance }}
          minZoom={0.22}
          maxZoom={2}
          panOnDrag
          zoomOnScroll
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          onMove={(_, viewport) => {
            cameraByMap.current.set(current.id, viewport)
            applySemanticZoom(surface.current, viewport.zoom)
          }}
        >
          <Controls position="bottom-left" showInteractive={false} className="terra-controls" />
          <MiniMap
            ariaLabel="小地图"
            className="terra-minimap"
            position="bottom-right"
            pannable
            zoomable
            nodeColor={node => node.data.status === 'complete' ? '#48bb78' : node.data.status === 'active' ? '#63b3ed' : node.data.status === 'explored' ? '#55c8c6' : '#435678'}
            nodeBorderRadius={15}
            maskColor="rgba(5, 9, 17, .7)"
            style={{ width: 112, height: 72 }}
          />
        </ReactFlow>
        </SpotlightContext.Provider>
      </div>

      <div className="terra-hud pointer-events-none relative z-10 order-first min-w-0 shrink-0 p-2 pb-0 sm:absolute sm:inset-x-0 sm:top-0 sm:p-5">
        <Card className="terra-glass pointer-events-auto dark max-h-[30dvh] w-full min-w-0 gap-2 overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl p-2.5 text-slate-100 sm:max-h-[48dvh] sm:max-w-lg sm:p-4">
          <nav className="flex min-w-0 items-center gap-1" aria-label="地图层级">
            {path.length > 1 && <Button size="icon-sm" variant="ghost" className="shrink-0" aria-label="返回上层地图"
              onClick={() => setPath(previous => previous.length > 1 ? previous.slice(0, -1) : previous)}><ArrowLeft className="size-4" /></Button>}
            <div ref={breadcrumb} className="terra-breadcrumb flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
              {path.map(map => (
                <Button key={map.id} variant="ghost" size="sm" className="h-7 max-w-full shrink-0 justify-start px-2"
                  title={map.title} aria-current={map.id === current.id ? 'page' : undefined}
                  onClick={() => setPath(previous => {
                    const position = previous.findIndex(ancestor => ancestor.id === map.id)
                    return position >= 0 ? previous.slice(0, position + 1) : previous
                  })}><span className="truncate">{map.title}</span></Button>
              ))}
            </div>
          </nav>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1" aria-label="地图探索进度">
            <ExplorationProgress key={current.id} explored={metrics.explored} total={metrics.total} percent={metrics.percent}
              startPercent={startPercent} feedbackId={activeFeedback?.id} />
            <div className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-1 text-xs text-emerald-100">
                <span>已掌握</span><span className="font-medium tabular-nums">{metrics.mastered}/{metrics.total} · {metrics.masteredPercent}%</span>
              </div>
              <Progress value={metrics.masteredPercent} aria-label="已掌握"
                className="h-1 bg-emerald-950 [&_[data-slot=progress-indicator]]:bg-emerald-400" />
            </div>
          </div>
          {metrics.weakCount > 0 && <WeakBadge count={metrics.weakCount} />}
          {current.route && <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-300">
            <Compass className="mt-0.5 size-3.5 shrink-0 text-sky-300" aria-hidden="true" />
            <span className="line-clamp-1 wrap-anywhere sm:line-clamp-2" title={current.route}>{current.route}</span>
          </p>}
          {current.children.length > 0 && scope.overviewIds.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="本层导览">
              {scope.overviewIds.map(id => {
                const { node, region } = entries.get(id)!
                return <Button key={id} size="sm" variant="outline" className="h-auto max-w-full flex-wrap py-1"
                  title={node.title} onClick={() => onOpenNode(node, region)}>
                  {guideLabel(node)}
                  <span className="text-xs text-slate-300">{studyLabel(project.progress[id])}</span>
                  <WeakBadge count={weakCounts.get(id) ?? 0} />
                </Button>
              })}
            </div>
          )}
          {chapter && <ChapterPreparation key={`${current.id}:${chapter.id}`} projectId={project.id}
            chapterId={chapter.id} needsLessons={chapter.nodes.some(node => !node.lesson
              || node.lesson.status === 'partial' || node.lesson.status === 'failed')} />}
          {relatedLinks.length > 0 && (
            <Collapsible key={current.id} className="terra-routes rounded-lg border">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="h-7 w-full justify-start gap-1.5 text-xs">
                  <Route aria-hidden="true" />星际航线
                  <span className="text-slate-300 tabular-nums">{relatedLinks.length}</span>
                  <ChevronDown className="terra-route-chevron ml-auto" aria-hidden="true" />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="max-h-36 space-y-1 overflow-y-auto overscroll-contain p-1">
                {relatedLinks.map(link => (
                  <div key={`${link.source}->${link.target}`} className="terra-route-row space-y-1 rounded-md border px-2 py-1.5 text-xs">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-2">
                      {([link.source, link.target] as const).map((id, index) => {
                        const entry = entries.get(id)
                        const title = index === 0 ? link.source_title : link.target_title
                        const scopeTitle = index === 0 ? link.source_scope : link.target_scope
                        return <Fragment key={id}>
                          {index === 1 && <ArrowRight className="size-3 shrink-0 text-sky-300" aria-label="指向" />}
                          <div className="min-w-0">
                            <p className="truncate text-slate-400" title={scopeTitle}>{scopeTitle}</p>
                            {entry ? <Button variant="link" size="sm" className="h-auto max-w-full p-0 text-start text-xs text-sky-200 whitespace-normal wrap-anywhere"
                              onClick={() => onOpenNode(entry.node, entry.region)}>{title}</Button> : <span>{title}</span>}
                          </div>
                        </Fragment>
                      })}
                    </div>
                    <p className="flex flex-wrap items-baseline gap-1 text-slate-300 wrap-anywhere">
                      <Badge variant="outline" className="border-sky-300/25 text-[10px] text-sky-100">
                        {/延伸|拓展|扩展/.test(link.label) ? '延伸' : '先修'}
                      </Badge>
                      {link.label}
                    </p>
                  </div>
                ))}
              </CollapsibleContent>
            </Collapsible>
          )}
          <div role="status" aria-atomic="true" className={completed.length ? 'text-sm font-medium text-emerald-200' : 'sr-only'}>
            {completed.map(item => `${item.title}${item.verb}`).join('、')}
            {metrics.percent > startPercent && ` · 本图探索度 +${metrics.percent - startPercent} 个百分点`}
          </div>
        </Card>
      </div>
    </div>
  )
}

function ExplorationProgress({ explored, total, percent, startPercent, feedbackId }: {
  explored: number; total: number; percent: number; startPercent: number; feedbackId?: number
}) {
  const [animation, setAnimation] = useState<{ id: number; value: number } | null>(null)
  const shouldAnimate = feedbackId !== undefined && startPercent < percent
  const displayed = shouldAnimate ? (animation?.id === feedbackId ? animation.value : startPercent) : percent

  useEffect(() => {
    if (feedbackId === undefined || startPercent >= percent) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAnimation({ id: feedbackId, value: percent })
      return
    }
    const id = feedbackId
    const started = performance.now()
    let frame: number
    function advance(now: number) {
      const fraction = Math.min(1, Math.max(0, (now - started) / 670))
      const eased = 1 - (1 - fraction) ** 3
      setAnimation({ id, value: Math.round(startPercent + (percent - startPercent) * eased) })
      if (fraction < 1) frame = requestAnimationFrame(advance)
    }
    frame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frame)
  }, [feedbackId, startPercent, percent])

  return <div className="space-y-1">
    <div className="flex flex-wrap items-baseline justify-between gap-x-1 text-xs text-sky-100">
      <span>已探索</span><span className="font-medium tabular-nums">{explored}/{total} · {displayed}%</span>
    </div>
    <Progress aria-label="已探索" value={displayed} aria-valuenow={percent} aria-valuetext={`${percent}%`}
      className="h-1 bg-sky-950 [&_[data-slot=progress-indicator]]:bg-sky-400 [&_[data-slot=progress-indicator]]:transition-none" />
  </div>
}
