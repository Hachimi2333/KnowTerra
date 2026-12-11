import {
  BaseEdge, Controls, getBezierPath, Handle, MiniMap, Position, ReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps, type ReactFlowInstance, type Viewport,
} from '@xyflow/react'
import { ArrowLeft, ArrowRight, ChevronDown, Compass, GitFork, Route } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Progress } from '@/components/ui/progress'
import { api, errorText, type ChapterOrchestrateStatus, type ExplorationMap, type KnowledgeNode,
  type Project, type Region } from '@/lib/api'

type SiteSpotlight = 'focus' | 'neighbor' | 'dimmed'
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
  shape: number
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

const terrainPaths = [
  'M28 75 Q28 45 69 37 L107 15 Q130 5 159 28 L194 36 Q226 35 250 63 L272 86 Q287 112 263 134 L225 148 Q204 173 172 164 L133 173 Q111 179 88 157 L57 147 Q18 145 15 115 Z',
  'M23 77 Q40 51 80 48 L107 24 Q134 10 169 30 L194 25 Q224 20 248 53 L271 71 Q288 100 263 120 L245 144 Q226 167 189 158 L151 177 Q124 182 99 158 L62 156 Q33 153 27 127 L12 108 Q7 93 23 77 Z',
  'M27 84 Q26 57 55 52 L83 40 Q115 9 150 25 L174 41 Q205 24 231 43 L252 66 Q282 77 275 114 L255 133 Q250 155 212 158 L181 168 Q145 151 118 170 L86 168 Q63 165 48 138 L23 128 Q7 110 27 84 Z',
  'M19 83 Q31 54 63 52 L102 27 Q132 10 161 33 L183 37 Q218 24 247 52 L265 76 Q285 87 269 120 L250 134 Q223 158 192 150 L162 170 Q129 177 105 156 L68 156 Q49 154 41 133 L18 117 Q7 104 19 83 Z',
]

function SiteNode({ id, data }: NodeProps<Site>) {
  const label = `${data.terrain ? '进入子地图' : '学习'}：${data.title}`
  const path = terrainPaths[data.shape % terrainPaths.length]
  return (
    <div className={data.terrain ? 'terra-site-wrapper terra-terrain-node' : 'terra-site-wrapper'}
      data-spotlight={data.spotlight}
      onPointerEnter={event => { if (event.pointerType === 'mouse') data.onHover(id) }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') data.onHover(null) }}
      onFocus={event => { if (event.target.matches(':focus-visible')) data.onKeyboardFocus(id) }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) data.onKeyboardFocus(null) }}>
      <Button
        type="button"
        variant="ghost"
        aria-label={label}
        aria-description={[data.count, data.next && '推荐下一站', data.weakCount > 0 && `待巩固 ${data.weakCount}`].filter(Boolean).join('，')}
        title={data.detail}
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
            <path d={path} className="terra-land-mass" />
            <path d={path} className="terra-land-outline" />
            <path d={path} className="terra-contour" transform="translate(15 10) scale(.9)" />
            <path d={path} className="terra-contour" transform="translate(31 19) scale(.79)" />
          </svg>
        )}
        {data.pulse !== undefined && <span key={data.pulse} className="terra-unlock-wave" aria-hidden="true" />}
        <span className="terra-site-content">
          {data.terrain ? <GitFork className="terra-totem" aria-hidden="true" /> : <span className="terra-stone" aria-hidden="true" />}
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
}

type LeyLineEdge = Edge<{ pulse?: number; spotlight?: 'active' | 'dimmed'; recommended?: boolean }>

function LeyLine({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<LeyLineEdge>) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  return <g className="terra-leyline-route" data-spotlight={data?.spotlight} data-recommended={data?.recommended || undefined}>
    <BaseEdge id={id} path={path} className="terra-leyline" />
    <path d={path} className="terra-leyline-signal" aria-hidden="true" />
    {data?.pulse !== undefined && (
      <path key={data.pulse} d={path} pathLength={100} className="terra-unlock-signal" aria-hidden="true" />
    )}
  </g>
}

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
  const owners = new Map<string, string>()
  const sites: Site[] = []

  current.children.forEach((map, index) => {
    const id = `map:${map.id}`
    const childScope = scopes.get(map.id)!
    const leaves = childScope.ids
    for (const leaf of leaves) owners.set(leaf, id)
    const childMetrics = mapMetrics(map)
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
        open: () => setPath([...path, map, child]),
      })
    }
    sites.push({
      id, type: 'site', position: { x: (index % 2) * 340 + (index % 4 === 2 ? 28 : 0), y: Math.floor(index / 2) * 218 + (index % 2) * 32 },
      data: {
        title: map.title, detail: map.route, terrain: true, shape: index,
        count: `${childMetrics.percent}% 探索`, weakCount: childMetrics.weakCount,
        status: childMetrics.status, pulse: pulseFor(leaves), preview: preview.slice(0, preview.length > 6 ? 5 : 6), previewTotal: preview.length,
        next: Boolean(nextId && leaves.includes(nextId)),
        onHover: setHoveredSiteId, onKeyboardFocus: setKeyboardSiteId,
        open: () => setPath([...path, map]),
      },
    })
  })

  const leafY = current.children.length ? Math.ceil(current.children.length / 2) * 218 + 42 : 18
  scope.visibleIds.forEach((id, index) => {
    const entry = entries.get(id)
    if (!entry) return
    const progress = project.progress[id]
    owners.set(id, id)
    sites.push({
      id, type: 'site', position: { x: (index % 3) * 208, y: leafY + Math.floor(index / 3) * 155 + (index % 3) * 20 },
      data: {
        title: entry.node.title, detail: entry.node.summary, terrain: false, shape: 0,
        status: leafStatus(id), pulse: pulseFor([id]),
        count: studyLabel(progress), weakCount: weakCounts.get(id) ?? 0,
        guide: scope.overviewIds.includes(id) ? guideLabel(entry.node) : undefined,
        next: id === nextId,
        onHover: setHoveredSiteId, onKeyboardFocus: setKeyboardSiteId,
        open: () => onOpenNode(entry.node, entry.region),
      },
    })
  })

  const spotlightId = feedbackPaused ? null : hoveredSiteId ?? keyboardSiteId
  const recommendedSite = nextId ? owners.get(nextId) : undefined
  const connectedIds = new Set<string>()
  const connectedEdgeIds = new Set<string>()
  const siteById = new Map(sites.map(site => [site.id, site]))
  const links = new Map<string, LeyLineEdge>()
  for (const edge of project.edges) {
    if (crossEdges.has(`${edge.source}->${edge.target}`)) continue
    const source = owners.get(edge.source)
    const target = owners.get(edge.target)
    if (!source || !target || source === target) continue
    const id = `${source}->${target}`
    const pulse = activeFeedback?.gains.has(edge.source) ? activeFeedback.id : links.get(id)?.data?.pulse
    if (spotlightId === source || spotlightId === target) {
      connectedIds.add(source)
      connectedIds.add(target)
      connectedEdgeIds.add(id)
    }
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
  if (spotlightId) {
    for (const site of sites) {
      site.data.spotlight = site.id === spotlightId ? 'focus' : connectedIds.has(site.id) ? 'neighbor' : 'dimmed'
      site.zIndex = site.id === spotlightId ? 2 : undefined
    }
    for (const link of links.values()) {
      link.data = { ...link.data, spotlight: connectedEdgeIds.has(link.id) ? 'active' : 'dimmed' }
    }
  }
  const savedCamera = cameraByMap.current.get(current.id)

  return (
    <div className="terra-world relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" ref={surface}
      data-celebrating={activeFeedback ? true : undefined}
      onPointerMove={event => {
        if (event.pointerType !== 'mouse') return
        const bounds = event.currentTarget.getBoundingClientRect()
        event.currentTarget.style.setProperty('--terra-star-x', `${(event.clientX - bounds.left) / bounds.width * 10 - 5}px`)
        event.currentTarget.style.setProperty('--terra-star-y', `${(event.clientY - bounds.top) / bounds.height * 10 - 5}px`)
      }}
      onPointerLeave={event => {
        setHoveredSiteId(null)
        event.currentTarget.style.removeProperty('--terra-star-x')
        event.currentTarget.style.removeProperty('--terra-star-y')
      }}>
      <div ref={canvas} className="terra-canvas relative min-h-0 min-w-0 flex-1" onPointerLeave={() => setHoveredSiteId(null)}>
        <ReactFlow
          key={current.id}
          className="dark"
          nodes={sites}
          edges={[...links.values()]}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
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
      </div>

      <div className="terra-hud pointer-events-none relative z-10 order-first min-w-0 shrink-0 p-2 pb-0 sm:absolute sm:inset-x-0 sm:top-0 sm:p-5">
        <Card className="terra-glass pointer-events-auto dark max-h-[30dvh] w-full min-w-0 gap-2 overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl p-2.5 text-slate-100 sm:max-h-[48dvh] sm:max-w-lg sm:p-4">
          <nav className="flex min-w-0 items-center gap-1" aria-label="地图层级">
            {path.length > 1 && <Button size="icon-sm" variant="ghost" className="shrink-0" aria-label="返回上层地图"
              onClick={() => setPath(path.slice(0, -1))}><ArrowLeft className="size-4" /></Button>}
            <div ref={breadcrumb} className="terra-breadcrumb flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
              {path.map((map, index) => (
                <Button key={map.id} variant="ghost" size="sm" className="h-7 max-w-full shrink-0 justify-start px-2"
                  title={map.title} aria-current={map.id === current.id ? 'page' : undefined}
                  onClick={() => setPath(path.slice(0, index + 1))}><span className="truncate">{map.title}</span></Button>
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
