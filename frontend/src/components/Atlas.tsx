import { Delaunay } from 'd3-delaunay'
import { Check, Compass, LocateFixed, Minus, Plus } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { KnowledgeNode, Region, World } from '@/lib/api'
import { Button } from './ui'

type Point = [number, number]
type View = { x: number; y: number; scale: number }
const WIDTH = 980
const HEIGHT = 690
const DETAIL_SCALE = 1.72
const DEFAULT_VIEW: View = { x: 0, y: 0, scale: 1 }
const COAST = 'M141 270C147 244 171 238 168 210L184 182 215 178 230 156 259 155 279 129 320 132 337 110 375 122 396 109 435 126 474 125 515 111 540 122 578 112 601 130 640 129 661 154 707 145 722 161 761 169 767 196 805 215 813 241 843 248 854 287 836 323 861 353 848 388 819 402 827 432 806 461 770 472 763 503 725 507 696 535 666 530 642 552 602 545 567 573 538 567 512 585 474 571 443 584 418 566 382 570 363 545 329 544 308 517 276 523 251 495 212 497 203 465 168 451 165 414 147 390 151 364 126 342 136 310 119 292Z'

const coordinates: Point[][] = [
  [], [[490, 345]], [[320, 326], [648, 368]], [[307, 273], [644, 258], [476, 466]],
  [[309, 278], [626, 260], [658, 452], [355, 466]],
  [[278, 271], [477, 207], [699, 282], [606, 465], [345, 459]],
  [[260, 270], [480, 228], [702, 266], [663, 453], [467, 466], [289, 443]],
  [[256, 255], [467, 213], [710, 259], [690, 439], [502, 482], [317, 439], [491, 348]],
]

const palettes = [
  { fill: '#b8cdaa', contour: '#526c4d', edge: '#647e59' },
  { fill: '#acc9b1', contour: '#476d57', edge: '#4f775b' },
  { fill: '#a8c3bd', contour: '#4c7169', edge: '#56796d' },
  { fill: '#d9c6a0', contour: '#88734d', edge: '#90794e' },
  { fill: '#bfcba2', contour: '#5e7440', edge: '#6a794b' },
  { fill: '#c2c9ad', contour: '#667756', edge: '#75815e' },
  { fill: '#d6c5b1', contour: '#866f5f', edge: '#927b68' },
]

function coastlineEdges(polygon: Iterable<Point>) {
  const vertices = [...polygon]
  const points: Point[] = []
  for (let index = 0; index < vertices.length - 1; index++) {
    const [x, y] = vertices[index]
    const [nextX, nextY] = vertices[index + 1]
    const dx = nextX - x
    const dy = nextY - y
    points.push([x, y])
    const subdivisions = Math.ceil(Math.hypot(dx, dy) / 44)
    for (let step = 1; step < subdivisions; step++) {
      const fraction = step / subdivisions
      const px = x + dx * fraction
      const py = y + dy * fraction
      points.push([px + Math.sin(py * 0.08) * 10, py + Math.sin(px * 0.068) * 11])
    }
  }
  return `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`
}

function contour(center: Point, index: number, seed: number) {
  const radius = 32 + index * 26
  const points: Point[] = []
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * 2 * Math.PI
    const r = radius * (1 + Math.sin(a * 3 + seed) * 0.15 + Math.cos(a * 5 + seed) * 0.07)
    points.push([center[0] + Math.cos(a) * r * 1.28, center[1] + Math.sin(a) * r * 0.72])
  }
  return `M${points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`
}

function bridge(a: Point, b: Point) {
  const mx = (a[0] + b[0]) / 2
  const my = (a[1] + b[1]) / 2 - 24
  return `M${a}Q${mx},${my} ${b}`
}

function keyboardActivate(event: KeyboardEvent, action: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    action()
  }
}

function resolvedLayout(regions: Region[]) {
  const centers = coordinates[regions.length] ?? coordinates[4]
  const voronoi = Delaunay.from(centers).voronoi([0, 0, WIDTH, HEIGHT])
  return regions.map((region, index) => {
    const center = centers[index]
    const distances = centers.filter((_, i) => i !== index).map(([x, y]) => Math.hypot(x - center[0], y - center[1]))
    const radius = Math.min(86, Math.min(...distances) * 0.33)
    const positions = region.nodes.map((node, slot) => {
      const angle = (-0.83 + slot * 2 / region.nodes.length) * Math.PI
      const x = center[0] + (region.nodes.length > 1 ? Math.cos(angle) * radius : 0)
      const y = center[1] + (region.nodes.length > 1 ? Math.sin(angle) * radius * 0.82 : 0)
      return { node, point: [x, y] as Point }
    })
    return { region, center, positions, shape: coastlineEdges(voronoi.cellPolygon(index) ?? []), palette: palettes[index] }
  })
}

interface AtlasProps {
  world: World
  focus: { regionId: string; stamp: number } | null
  activeRegion: string | null
  activeNode: string | null
  onRegion: (region: Region | null) => void
  onNode: (node: KnowledgeNode, region: Region) => void
}

export function Atlas({ world, focus, activeRegion, activeNode, onRegion, onNode }: AtlasProps) {
  const svg = useRef<SVGSVGElement>(null)
  const dragging = useRef<{ id: number; point: Point; view: View } | null>(null)
  const [view, setView] = useState<View>(DEFAULT_VIEW)
  const [flying, setFlying] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const ids = useId().replaceAll(':', '')
  const layout = useMemo(() => resolvedLayout(world.regions), [world.regions])
  const pointByNode = useMemo(() => new Map(layout.flatMap(entry => entry.positions.map(position => [position.node.id, { point: position.point, region: entry.region.id }] as const))), [layout])
  const regionById = useMemo(() => new Map(layout.map(entry => [entry.region.id, entry])), [layout])
  const overviewEdges = useMemo(() => {
    const found = new Set<string>()
    return world.edges.flatMap(edge => {
      const from = pointByNode.get(edge.source)?.region
      const to = pointByNode.get(edge.target)?.region
      if (!from || !to || from === to) return []
      const key = [from, to].sort().join(':')
      if (found.has(key)) return []
      found.add(key)
      return [{ key, from: regionById.get(from)!.center, to: regionById.get(to)!.center }]
    })
  }, [world.edges, pointByNode, regionById])
  const detailed = view.scale >= DETAIL_SCALE

  function svgPoint(clientX: number, clientY: number): Point {
    const matrix = svg.current?.getScreenCTM()?.inverse()
    const point = matrix ? new DOMPoint(clientX, clientY).matrixTransform(matrix) : { x: clientX, y: clientY }
    return [point.x, point.y]
  }

  function zoomAbout(multiplier: number, point: Point) {
    setView(current => {
      const scale = Math.max(0.85, Math.min(5.2, current.scale * multiplier))
      const ratio = scale / current.scale
      return { scale, x: point[0] - (point[0] - current.x) * ratio, y: point[1] - (point[1] - current.y) * ratio }
    })
  }

  useEffect(() => {
    const element = svg.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const delta = Math.max(-180, Math.min(180, event.deltaY * (event.deltaMode === 1 ? 14 : 1)))
      setFlying(false)
      zoomAbout(Math.exp(-delta * 0.0032), svgPoint(event.clientX, event.clientY))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [])

  useEffect(() => {
    if (!focus) return
    const entry = regionById.get(focus.regionId)
    if (!entry) return
    const scale = 2.54
    setFlying(true)
    setView({ scale, x: WIDTH / 2 - entry.center[0] * scale, y: HEIGHT / 2 - entry.center[1] * scale })
  }, [focus, regionById])

  function startPan(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || (event.target as Element).closest('[data-map-action]')) return
    dragging.current = { id: event.pointerId, point: svgPoint(event.clientX, event.clientY), view }
    event.currentTarget.setPointerCapture(event.pointerId)
    setFlying(false)
    setIsDragging(true)
  }

  function movePan(event: PointerEvent<SVGSVGElement>) {
    const session = dragging.current
    if (!session || event.pointerId !== session.id) return
    const point = svgPoint(event.clientX, event.clientY)
    setView({ scale: session.view.scale, x: session.view.x + point[0] - session.point[0], y: session.view.y + point[1] - session.point[1] })
  }

  function endPan(event: PointerEvent<SVGSVGElement>) {
    if (dragging.current?.id !== event.pointerId) return
    dragging.current = null
    setIsDragging(false)
  }

  function reset() {
    setFlying(true)
    setView(DEFAULT_VIEW)
    onRegion(null)
  }

  return (
    <div className="atlas-frame">
      <svg
        ref={svg} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-label="知识地图" role="group"
        className={`atlas-svg ${detailed ? 'is-detailed' : ''} ${isDragging ? 'is-dragging' : ''}`}
        onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan}
      >
        <defs>
          <pattern id={`${ids}-water`} width="34" height="34" patternUnits="userSpaceOnUse">
            <path d="M34 0H0V34" fill="none" stroke="#637e75" strokeOpacity=".13" strokeWidth=".7" />
            <circle cx="0" cy="0" r="1.2" fill="#70877a" opacity=".15" />
          </pattern>
          <pattern id={`${ids}-land`} width="7" height="9" patternUnits="userSpaceOnUse">
            <circle cx="1.7" cy="2" r=".7" fill="#496448" fillOpacity=".22" />
            <circle cx="5.3" cy="6" r=".45" fill="#496448" fillOpacity=".18" />
          </pattern>
          <clipPath id={`${ids}-coast`}><path d={COAST} /></clipPath>
          {layout.map(({ region, shape }) => <clipPath id={`${ids}-${region.id}`} key={region.id}><path d={shape} /></clipPath>)}
        </defs>
        <rect width={WIDTH} height={HEIGHT} fill="#e9eee6" />
        <rect width={WIDTH} height={HEIGHT} fill={`url(#${ids}-water)`} />
        <g className={flying ? 'atlas-transform is-flying' : 'atlas-transform'} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <g className="shore-decoration" aria-hidden="true">
            <path d={COAST} fill="none" stroke="#788e80" strokeOpacity=".12" strokeWidth="35" />
            <path d={COAST} fill="none" stroke="#788e80" strokeOpacity=".18" strokeWidth="19" />
            <path d={COAST} fill="#d5ddc5" stroke="#6f947f" strokeWidth="2.8" />
            <path d="m875 464 12-10 18 11 3 19-21 15-15-11zM90 421l16-9 6 13-12 15-13-6zM809 539l17-4 13 12-8 12-21 3-10-10z" fill="#c5d5bf" stroke="#829988" strokeWidth="1.4" />
            <path d="M28 528q24-10 48 0t48 0m-84 13q24-10 48 0m750-365q24-10 48 0t48 0m-54 12q24-10 48 0" stroke="#91a598" fill="none" opacity=".43" />
          </g>
          <g clipPath={`url(#${ids}-coast)`}>
            {layout.map(({ region, shape, center, palette }, index) => {
              const explored = region.nodes.filter(node => world.progress[node.id]?.explored).length
              const isSelected = activeRegion === region.id
              return (
                <g key={region.id}>
                  <path d={shape} fill={palette.fill} stroke={palette.edge} strokeWidth="1.45" className="atlas-region-shape" data-map-action={!detailed ? '' : undefined} onClick={!detailed ? () => onRegion(region) : undefined} />
                  <g clipPath={`url(#${ids}-${region.id})`} className="atlas-ink" aria-hidden="true">
                    <path d={shape} fill={`url(#${ids}-land)`} />
                    <path d={shape} fill="#326342" opacity={explored / region.nodes.length * 0.24} />
                    {Array.from({ length: 9 }, (_, line) => <path d={contour(center, line, index + 0.4)} key={line} fill="none" stroke={palette.contour} strokeWidth={line % 3 === 1 ? 1.35 : 0.8} opacity={line % 3 === 1 ? 0.42 : 0.24} />)}
                    {isSelected && <path d={shape} fill="none" stroke="#1e503c" strokeWidth="4.3" />}
                  </g>
                </g>
              )
            })}
          </g>
          <path d={COAST} className="atlas-ink" fill="none" stroke="#66836e" strokeWidth="2.1" />
          <g className="atlas-overview-routes" fill="none" aria-hidden="true">
            {overviewEdges.map(edge => <path key={edge.key} d={bridge(edge.from, edge.to)} />)}
          </g>
          <g className="atlas-label-layer" aria-hidden={detailed}>
            {layout.map(({ region, center, palette }) => {
              const explored = region.nodes.filter(node => world.progress[node.id]?.explored).length
              const width = Math.max(132, Math.min(218, region.title.length * 16 + 44))
              const label = region.title.length > 10 ? `${region.title.slice(0, 9)}…` : region.title
              return (
                <g key={region.id} transform={`translate(${center})`} data-map-action="" className="atlas-region-label" tabIndex={detailed ? -1 : 0} role="button" aria-label={`探索${region.title}`} onClick={() => onRegion(region)} onKeyDown={event => keyboardActivate(event, () => onRegion(region))}>
                  <rect x={-width / 2} y="-31" width={width} height="63" rx="10" fill="#f9f9ee" stroke={palette.edge} strokeWidth="1.1" />
                  <text className="atlas-region-name" x="0" y="-2" textAnchor="middle">{label}</text>
                  <text className="atlas-region-count" x="0" y="18" textAnchor="middle">{explored} / {region.nodes.length} 已探索</text>
                </g>
              )
            })}
          </g>
          <g className="atlas-node-layer" aria-hidden={!detailed}>
            <g className="atlas-node-routes" fill="none" aria-hidden="true">
              {world.edges.map(edge => {
                const from = pointByNode.get(edge.source)
                const to = pointByNode.get(edge.target)
                return from && to ? <path key={`${edge.source}-${edge.target}`} d={bridge(from.point, to.point)} /> : null
              })}
            </g>
            {layout.flatMap(({ region, positions }) => positions.map(({ node, point }) => {
              const explored = world.progress[node.id]?.explored
              const caption = node.title.length > 10 ? `${node.title.slice(0, 9)}…` : node.title
              const width = Math.max(caption.length * 11.8 + 14, 50)
              return (
                <g key={node.id} className={`atlas-node ${explored ? 'is-explored' : ''} ${activeNode === node.id ? 'is-active' : ''}`}
                  transform={`translate(${point}) scale(${Math.min(1, 2.8 / view.scale)})`} data-map-action="" role="button" tabIndex={detailed ? 0 : -1}
                  aria-label={`学习${node.title}`} onClick={() => onNode(node, region)} onKeyDown={event => keyboardActivate(event, () => onNode(node, region))}>
                  <rect className="atlas-node-hit" x={-width / 2} y="-12" width={width} height="47" fill="transparent" />
                  <circle r="10" className="atlas-node-mark" /><circle r="3.2" className="atlas-node-center" />
                  <rect className="atlas-node-tag" x={-width / 2} y="13" width={width} height="20" rx="5" />
                  <text y="26.5" textAnchor="middle">{caption}</text>
                </g>
              )
            }))}
          </g>
        </g>
      </svg>
      <div className="map-compass" aria-hidden="true"><span>N</span><Compass size={31} strokeWidth={1.3} /></div>
      <div className="map-scale" aria-label="地图缩放">
        <Button variant="ghost" size="icon" aria-label="放大地图" onClick={() => { setFlying(true); zoomAbout(1.36, [WIDTH / 2, HEIGHT / 2]) }}><Plus /></Button>
        <Button variant="ghost" size="icon" aria-label="缩小地图" onClick={() => { setFlying(true); zoomAbout(1 / 1.36, [WIDTH / 2, HEIGHT / 2]) }}><Minus /></Button>
        <Button variant="ghost" size="icon" aria-label="回到世界总览" onClick={reset}><LocateFixed /></Button>
      </div>
      <div className="map-legend" aria-hidden="true"><span><Check size={13} /> 已探索</span><span><i /> 未探索</span><span className="map-percent">{Math.round(view.scale * 100)}%</span></div>
    </div>
  )
}
