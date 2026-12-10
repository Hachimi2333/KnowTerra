import {
  BaseEdge, Controls, getBezierPath, Handle, MiniMap, Position, ReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps, type Viewport,
} from '@xyflow/react'
import { ArrowLeft, Compass, GitFork } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import type { ExplorationMap, KnowledgeNode, Project, Region } from '@/lib/api'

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

function SiteNode({ data }: NodeProps<Site>) {
  const label = `${data.terrain ? '进入子地图' : '学习'}：${data.title}`
  const path = terrainPaths[data.shape % terrainPaths.length]
  return (
    <div className={data.terrain ? 'terra-terrain-node' : undefined}>
      <Button
        type="button"
        variant="ghost"
        aria-label={label}
        title={data.detail}
        onClick={data.open}
        className={data.terrain ? 'terra-site terra-island nodrag nopan pointer-events-auto' : 'terra-site terra-crystal nodrag nopan pointer-events-auto'}
        data-status={data.status}
      >
        <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0!" />
        {data.terrain && (
          <svg className="terra-land" viewBox="0 0 290 184" aria-hidden="true">
            <path d={path} className="terra-land-mass" />
            <path d={path} className="terra-contour" transform="translate(15 10) scale(.9)" />
            <path d={path} className="terra-contour" transform="translate(31 19) scale(.79)" />
          </svg>
        )}
        {data.pulse !== undefined && <span key={data.pulse} className="terra-unlock-wave" aria-hidden="true" />}
        <span className="terra-site-content">
          {data.terrain ? <GitFork className="terra-totem" aria-hidden="true" /> : <span className="terra-stone" aria-hidden="true" />}
          <span className="terra-site-name">{data.title}</span>
          <span className="terra-site-status">{data.count}{data.next ? ' · 推荐' : ''}</span>
        </span>
        <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0!" />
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

type LeyLineEdge = Edge<{ pulse?: number }>

function LeyLine({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<LeyLineEdge>) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  return <>
    <BaseEdge id={id} path={path} className="terra-leyline" />
    <path d={path} className="terra-leyline-signal" aria-hidden="true" />
    {data?.pulse !== undefined && (
      <path key={data.pulse} d={path} pathLength={100} className="terra-unlock-signal" aria-hidden="true" />
    )}
  </>
}

const nodeTypes = { site: SiteNode }
const edgeTypes = { leyline: LeyLine }

function mappedNodes(map: ExplorationMap): string[] {
  return [...map.node_ids, ...map.children.flatMap(mappedNodes)]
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
    applySemanticZoom(surface.current, cameraByMap.current.get(current.id)?.zoom ?? 1, true)
  }, [current.id])
  const entries = useMemo(() => new Map(project.regions.flatMap(region =>
    region.nodes.map(node => [node.id, { node, region }] as const)
  )), [project.regions])
  const ids = mappedNodes(current)
  const explored = ids.filter(id => project.progress[id]?.explored).length
  const nextId = ids.find(id => !project.progress[id]?.explored)
  const percent = ids.length ? Math.round(explored / ids.length * 100) : 0
  function leafStatus(id: string): Status {
    const progress = project.progress[id]
    return progress?.mastered ? 'complete' : progress?.explored ? 'explored' : progress ? 'active' : 'unseen'
  }

  function mapStatus(leaves: string[]): Status {
    if (leaves.length && leaves.every(id => project.progress[id]?.explored)) return 'complete'
    return leaves.some(id => leafStatus(id) !== 'unseen') ? 'active' : 'unseen'
  }

  const activeFeedback = feedbackPaused ? null : feedback
  const pulseFor = (leaves: string[]) => leaves.some(id => activeFeedback?.gains.has(id)) ? activeFeedback?.id : undefined
  const progressGain = ids.filter(id => activeFeedback?.gains.get(id)?.explored).length
  const startPercent = ids.length ? Math.round((explored - progressGain) / ids.length * 100) : 0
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
    const leaves = mappedNodes(map)
    for (const leaf of leaves) owners.set(leaf, id)
    const visited = leaves.filter(leaf => project.progress[leaf]?.explored).length
    const preview: PreviewStop[] = []
    for (const leaf of map.node_ids) {
      const entry = entries.get(leaf)
      if (entry) preview.push({
        id: leaf, title: entry.node.title, status: leafStatus(leaf), terrain: false, pulse: pulseFor([leaf]),
        open: () => onOpenNode(entry.node, entry.region),
      })
    }
    for (const child of map.children) {
      preview.push({
        id: `map:${child.id}`, title: child.title, status: mapStatus(mappedNodes(child)), terrain: true, pulse: pulseFor(mappedNodes(child)),
        open: () => setPath([...path, map, child]),
      })
    }
    sites.push({
      id, type: 'site', position: { x: (index % 2) * 340 + (index % 4 === 2 ? 28 : 0), y: Math.floor(index / 2) * 218 + (index % 2) * 32 },
      data: {
        title: map.title, detail: map.route, terrain: true, shape: index,
        count: `${leaves.length ? Math.round(visited / leaves.length * 100) : 0}% 探索`,
        status: mapStatus(leaves), pulse: pulseFor(leaves), preview: preview.slice(0, preview.length > 6 ? 5 : 6), previewTotal: preview.length,
        next: Boolean(nextId && leaves.includes(nextId)),
        open: () => setPath([...path, map]),
      },
    })
  })

  const leafY = current.children.length ? Math.ceil(current.children.length / 2) * 218 + 42 : 18
  current.node_ids.forEach((id, index) => {
    const entry = entries.get(id)
    if (!entry) return
    const progress = project.progress[id]
    owners.set(id, id)
    sites.push({
      id, type: 'site', position: { x: (index % 3) * 184, y: leafY + Math.floor(index / 3) * 136 + (index % 3) * 20 },
      data: {
        title: entry.node.title, detail: entry.node.summary, terrain: false, shape: 0,
        status: leafStatus(id), pulse: pulseFor([id]),
        count: progress?.mastered ? '测验通过' : progress?.explored ? '已探索' : progress ? '探索中' : '待探索',
        next: id === nextId,
        open: () => onOpenNode(entry.node, entry.region),
      },
    })
  })

  const links = new Map<string, LeyLineEdge>()
  for (const edge of project.edges) {
    const source = owners.get(edge.source)
    const target = owners.get(edge.target)
    if (!source || !target || source === target) continue
    const id = `${source}->${target}`
    const pulse = activeFeedback?.gains.has(edge.source) ? activeFeedback.id : links.get(id)?.data?.pulse
    links.set(id, { id, type: 'leyline', source, target, data: { pulse } })
  }
  const savedCamera = cameraByMap.current.get(current.id)

  return (
    <div className="terra-world relative min-h-0 flex-1 overflow-hidden" ref={surface}
      data-celebrating={activeFeedback ? true : undefined}
      onPointerMove={event => {
        if (event.pointerType !== 'mouse') return
        const bounds = event.currentTarget.getBoundingClientRect()
        event.currentTarget.style.setProperty('--terra-star-x', `${(event.clientX - bounds.left) / bounds.width * 10 - 5}px`)
        event.currentTarget.style.setProperty('--terra-star-y', `${(event.clientY - bounds.top) / bounds.height * 10 - 5}px`)
      }}
      onPointerLeave={event => {
        event.currentTarget.style.removeProperty('--terra-star-x')
        event.currentTarget.style.removeProperty('--terra-star-y')
      }}>
      <ReactFlow
        key={current.id}
        className="dark"
        nodes={sites}
        edges={[...links.values()]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView={!savedCamera}
        defaultViewport={savedCamera}
        fitViewOptions={{ padding: 0.23, maxZoom: 1.12 }}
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

      <div className="terra-hud pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <div className="terra-glass pointer-events-auto max-w-xl space-y-2 rounded-xl p-3 sm:p-4">
          <nav className="flex flex-wrap items-center gap-x-1" aria-label="地图层级">
            {path.length > 1 && <Button size="icon-sm" variant="ghost" aria-label="返回上层地图" onClick={() => setPath(path.slice(0, -1))}>
              <ArrowLeft className="size-4" />
            </Button>}
            {path.map((map, index) => (
              <Button key={map.id} variant="ghost" size="sm" aria-current={map === current ? 'page' : undefined}
                onClick={() => setPath(path.slice(0, index + 1))}>{map.title}</Button>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <ExplorationProgress key={current.id} explored={explored} total={ids.length} percent={percent}
              startPercent={startPercent} feedbackId={activeFeedback?.id} />
          </div>
          <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-300">
            <Compass className="mt-0.5 size-3.5 shrink-0 text-sky-300" aria-hidden="true" />{current.route}
          </p>
          <div role="status" aria-atomic="true" className={completed.length ? 'text-sm font-medium text-emerald-200' : 'sr-only'}>
            {completed.map(item => `${item.title}${item.verb}`).join('、')}
            {percent > startPercent && ` · 本图探索度 +${percent - startPercent} 个百分点`}
          </div>
        </div>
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

  return <>
    <Progress aria-label="探索度" value={displayed} aria-valuenow={percent} aria-valuetext={`${percent}%`}
      className="h-1.5 bg-slate-700 [&_[data-slot=progress-indicator]]:bg-sky-400 [&_[data-slot=progress-indicator]]:transition-none" />
    <Badge variant="outline" className="border-sky-300/25 text-sky-100 tabular-nums">
      探索度 {explored}/{total} · <span aria-hidden="true">{displayed}%</span>
    </Badge>
  </>
}
