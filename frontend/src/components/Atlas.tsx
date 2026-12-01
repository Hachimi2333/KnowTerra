import {
  ArrowDownWideNarrow, BookOpen, Check, ChevronRight, CircleHelp, GitBranch, Hand,
  Layers3, Link2, List, Maximize, Minus, Network, Plus,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { KnowledgeNode, Region, World } from '@/lib/api'

const ZOOM_DETAIL = 1.25
const REGION_WIDTH = 344
const REGION_GAP = 54
const CARD_WIDTH = 155
const CARD_HEIGHT = 108
const colors = ['indigo', 'sky', 'amber', 'rose', 'violet', 'cyan', 'slate']
const exampleIcons = [List, GitBranch, Network, ArrowDownWideNarrow]

interface AtlasProps {
  world: World
  focus: { regionId: string; stamp: number } | null
  activeRegion: string | null
  activeNode: string | null
  onRegion: (region: Region | null) => void
  onNode: (node: KnowledgeNode, region: Region) => void
}

interface Camera { x: number; y: number; zoom: number }
interface Point { x: number; y: number }

function makeLayout(regions: Region[]) {
  const columns = regions.length > 4 ? 3 : Math.min(2, regions.length)
  const rows = Math.ceil(regions.length / columns)
  const rowHeight = Math.max(268, ...regions.map(area => 72 + Math.ceil(area.nodes.length / 2) * 120))
  const areas = regions.map((region, index) => {
    const x = (index % columns) * (REGION_WIDTH + REGION_GAP)
    const y = Math.floor(index / columns) * (rowHeight + 32)
    const cards = region.nodes.map((node, position) => ({
      node,
      x: x + 12 + position % 2 * 165,
      y: y + 51 + Math.floor(position / 2) * 120,
    }))
    return { region, color: colors[index], x, y, height: rowHeight, cards }
  })
  return { areas, width: columns * REGION_WIDTH + (columns - 1) * REGION_GAP, height: rows * rowHeight + (rows - 1) * 32 }
}

function line(from: Point, to: Point) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    const bend = dx * .5
    return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`
  }
  const bend = dy * .5
  return `M ${from.x} ${from.y} C ${from.x} ${from.y + bend} ${to.x} ${to.y - bend} ${to.x} ${to.y}`
}

function cardLine(from: Point, to: Point) {
  const x = to.x - from.x
  const y = to.y - from.y
  if (Math.abs(x) >= Math.abs(y)) {
    return line({ x: from.x + (x > 0 ? CARD_WIDTH : 0), y: from.y + CARD_HEIGHT / 2 },
      { x: to.x + (x > 0 ? 0 : CARD_WIDTH), y: to.y + CARD_HEIGHT / 2 })
  }
  return line({ x: from.x + CARD_WIDTH / 2, y: from.y + (y > 0 ? CARD_HEIGHT : 0) },
    { x: to.x + CARD_WIDTH / 2, y: to.y + (y > 0 ? 0 : CARD_HEIGHT) })
}

function areaLine(from: Point, to: Point, height: number) {
  if (from.y === to.y) {
    const left = Math.min(from.x, to.x)
    return line({ x: left + REGION_WIDTH, y: from.y + height / 2 }, { x: Math.max(from.x, to.x), y: from.y + height / 2 })
  }
  const [top, bottom] = from.y < to.y ? [from, to] : [to, from]
  return line({ x: top.x + REGION_WIDTH / 2, y: top.y + height - 4 }, { x: bottom.x + REGION_WIDTH / 2, y: bottom.y + 4 })
}

export function Atlas({ world, focus, activeRegion, activeNode, onRegion, onNode }: AtlasProps) {
  const layout = useMemo(() => makeLayout(world.regions), [world.regions])
  const view = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState<Camera | null>(null)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ id: number; start: Point; origin: Camera } | null>(null)
  const fit = Math.max(.27, Math.min(1, (size.width - 56) / layout.width, (size.height - 78) / layout.height))
  const overview = { zoom: fit, x: (size.width - layout.width * fit) / 2, y: (size.height - layout.height * fit) / 2 - 7 }
  const current = camera ?? overview
  const detail = current.zoom >= ZOOM_DETAIL
  const overviewRef = useRef(overview)
  overviewRef.current = overview
  const nodes = new Map(layout.areas.flatMap(area => area.cards.map(card => [card.node.id, card] as const)))
  const areaByNode = new Map(layout.areas.flatMap(area => area.cards.map(card => [card.node.id, area] as const)))
  const areaLinks = new Map<string, string>()
  for (const edge of world.edges) {
    const from = areaByNode.get(edge.source)
    const to = areaByNode.get(edge.target)
    if (from && to && from !== to) areaLinks.set([from.region.id, to.region.id].sort().join(':'), areaLine(from, to, from.height))
  }

  useEffect(() => {
    if (!view.current) return
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(view.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!view.current) return
    const board = view.current
    function wheel(event: WheelEvent) {
      if (!event.deltaY) return
      event.preventDefault()
      const bounds = board.getBoundingClientRect()
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 190 : 1)
      const factor = Math.exp(-Math.max(-160, Math.min(160, delta)) * .0024)
      const base = overviewRef.current
      const anchor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
      setCamera(previous => zoomAt(previous ?? base, factor, anchor, base.zoom))
    }
    board.addEventListener('wheel', wheel, { passive: false })
    return () => board.removeEventListener('wheel', wheel)
  }, [])

  useEffect(() => {
    if (!focus) {
      setCamera(null)
      return
    }
    const selected = layout.areas.find(area => area.region.id === focus.regionId)
    if (!selected) return
    setCamera({
      zoom: 1.43,
      x: size.width / 2 - (selected.x + REGION_WIDTH / 2) * 1.43,
      y: size.height / 2 - (selected.y + Math.min(selected.height, 280) / 2) * 1.43,
    })
  }, [focus, layout, size])

  function adjust(factor: number) {
    setCamera(zoomAt(current, factor, { x: size.width / 2, y: size.height / 2 }, fit))
  }

  function reset() {
    setCamera(null)
    onRegion(null)
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as Element).closest('button,[data-board-ui]')) return
    drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: current }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    const { start, origin } = drag.current
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!dragging && Math.hypot(dx, dy) < 3) return
    setDragging(true)
    setCamera({ ...origin, x: origin.x + dx, y: origin.y + dy })
  }

  function endDrag() {
    drag.current = null
    setDragging(false)
  }

  return (
    <section className="board-shell" aria-label="知识白板">
      <div ref={view} className={`board-view ${dragging ? 'is-dragging' : ''}`} tabIndex={0} aria-label="地图画布，可用加号减号缩放"
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return
          if (['+', '=', '-'].includes(event.key)) {
            event.preventDefault()
            adjust(event.key === '-' ? 1 / 1.22 : 1.22)
          }
        }}>
        <div className="board-world" style={{ width: layout.width, height: layout.height, transform: `translate(${current.x}px,${current.y}px) scale(${current.zoom})`, visibility: size.width ? 'visible' : 'hidden' }}>
          <svg className={`board-connectors area-links ${detail ? '' : 'show-links'}`} width={layout.width} height={layout.height} aria-hidden="true">
            {Array.from(areaLinks, ([key, d]) => <path key={key} d={d} />)}
          </svg>
          <svg className={`board-connectors ${detail ? 'show-links' : ''}`} width={layout.width} height={layout.height} aria-hidden="true">
            <defs><marker id="board-link-end" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="context-stroke" /></marker></defs>
            {world.edges.map(edge => {
              const from = nodes.get(edge.source)
              const to = nodes.get(edge.target)
              if (!from || !to) return null
              return <path key={`${edge.source}:${edge.target}`} d={cardLine(from, to)}
                className={activeNode === edge.source || activeNode === edge.target ? 'related' : ''} markerEnd="url(#board-link-end)"><title>{edge.label}</title></path>
            })}
          </svg>
          {layout.areas.map((area, index) => {
            const tone = { '--area-tone': `var(--tone-${area.color})`, '--area-soft': `var(--soft-${area.color})` } as CSSProperties
            const complete = area.region.nodes.filter(node => world.progress[node.id]?.explored).length
            const RegionIcon = (world.format === 'example' && exampleIcons[index]) || Layers3
            return (
              <div key={area.region.id} className={`board-area ${detail ? 'is-detailed' : ''}`} style={{ ...tone, left: area.x, top: area.y, width: REGION_WIDTH, height: area.height }}>
                <Card className="area-overview" aria-hidden={detail} style={{ visibility: detail ? 'hidden' : undefined }}>
                  <button type="button" aria-label={`探索${area.region.title}`} tabIndex={detail ? -1 : 0} onClick={() => onRegion(area.region)} className="area-hit">
                    <span className="area-top"><span className="area-icon"><RegionIcon size={19} /></span><Badge variant="secondary">{area.region.nodes.length} 张卡片</Badge></span>
                    <strong>{area.region.title}</strong>
                    <span className="area-summary">{area.region.summary}</span>
                    <span className="area-chips">{area.region.nodes.slice(0, 4).map(node => <span key={node.id}><BookOpen size={13} />{node.title}</span>)}</span>
                    <span className="area-footer"><span>{complete} 张已探索</span><span>展开区域 <ChevronRight size={14} /></span></span>
                  </button>
                </Card>
                <div className="area-detail" aria-hidden={!detail}>
                  <span className={`area-caption ${activeRegion === area.region.id ? 'current' : ''}`}><RegionIcon size={16} />{area.region.title}</span>
                  {area.cards.map(({ node, x, y }) => (
                    <Card key={node.id} className={`map-card ${node.id === activeNode ? 'is-selected' : ''}`}
                      style={{ left: x - area.x, top: y - area.y, width: CARD_WIDTH, height: CARD_HEIGHT }}>
                      <button aria-label={`学习${node.title}`} aria-pressed={node.id === activeNode} tabIndex={detail ? 0 : -1} onClick={() => onNode(node, area.region)}>
                        <span className="map-card-meta"><BookOpen size={13} />{world.progress[node.id]?.explored ? <Check size={13} aria-label="已探索" /> : node.quiz ? <CircleHelp size={12} aria-label="有测验" /> : <Link2 size={12} />}</span>
                        <strong>{node.title}</strong>
                        <span className="map-card-copy">{node.summary}</span>
                      </button>
                    </Card>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="board-legend" data-board-ui><Hand size={14} /> <span>拖动画布 · 滚轮缩放</span></div>
      <div className="zoom-controls" data-board-ui>
        <Button variant="ghost" size="icon" aria-label="缩小画布" onClick={() => adjust(1 / 1.22)}><Minus /></Button>
        <span aria-label="当前缩放比例">{Math.round(current.zoom / fit * 100)}%</span>
        <Button variant="ghost" size="icon" aria-label="放大画布" onClick={() => adjust(1.22)}><Plus /></Button>
        <Button variant="ghost" size="icon" aria-label="回到世界总览" onClick={reset}><Maximize /></Button>
      </div>
    </section>
  )
}

function zoomAt(camera: Camera, factor: number, anchor: Point, minimum: number): Camera {
  const zoom = Math.max(minimum * .76, Math.min(2.35, camera.zoom * factor))
  const ratio = zoom / camera.zoom
  return { zoom, x: anchor.x - (anchor.x - camera.x) * ratio, y: anchor.y - (anchor.y - camera.y) * ratio }
}
