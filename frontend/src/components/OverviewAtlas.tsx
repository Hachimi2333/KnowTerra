import dagre from '@dagrejs/dagre'
import {
  Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap,
  Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import { ArrowRight, CheckCircle2, Circle, CircleHelp, Maximize2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { KnowledgeNode, Region, World } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'

const NODE_WIDTH = 244
const NODE_HEIGHT = 114

interface OverviewNodeData extends Record<string, unknown> {
  node: KnowledgeNode
  region: Region
  regionIndex: number
  explored: boolean
  mastered: boolean
  isActive: boolean
  isDimmed: boolean
  onOpen: (node: KnowledgeNode, region: Region) => void
}

function OverviewNodeCard({ data }: NodeProps<Node<OverviewNodeData>>) {
  const tone = regionTone(data.regionIndex)
  return (
    <Card
      className={cn(
        'w-[244px] cursor-pointer gap-2 border-l-4 py-3 shadow-xs transition-all duration-150',
        tone.border,
        data.isActive && 'border-primary ring-2 ring-ring/50 shadow-md',
        data.isDimmed ? 'opacity-35' : 'opacity-100 hover:shadow-md'
      )}
    >
      <Handle type="target" position={Position.Left} className="size-2! border-background! bg-muted-foreground!" />
      <Handle type="target" position={Position.Top} id="top" className="size-2! border-background! bg-muted-foreground!" />
      <CardContent className="space-y-2 px-3.5">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className={cn('max-w-[150px] truncate text-[10px]', tone.badge)}>
            {data.region.title}
          </Badge>
          {data.explored ? (
            <CheckCircle2 className="size-3.5 shrink-0 text-primary" aria-label={data.mastered ? '已掌握' : '已探索'} />
          ) : data.node.quiz ? (
            <CircleHelp className="size-3.5 shrink-0 text-muted-foreground" aria-label="包含测验" />
          ) : (
            <Circle className="size-3 shrink-0 text-muted-foreground/60" />
          )}
        </div>

        <div className="space-y-1">
          <div className="truncate text-sm font-semibold leading-tight text-foreground">
            {data.node.title}
          </div>
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {data.node.summary}
          </p>
        </div>

        {data.isActive && (
          <div className="flex justify-end pt-0.5">
            <Button
              type="button"
              size="xs"
              className="h-6 gap-1 px-2 text-[11px]"
              onClick={event => {
                event.stopPropagation()
                data.onOpen(data.node, data.region)
              }}
            >
              <span>打开文档</span>
              <ArrowRight className="size-3" />
            </Button>
          </div>
        )}
      </CardContent>
      <Handle type="source" position={Position.Right} className="size-2! border-background! bg-muted-foreground!" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="size-2! border-background! bg-muted-foreground!" />
    </Card>
  )
}

const overviewNodeTypes = { overviewNode: OverviewNodeCard }

function computeDagreLayout(
  world: World,
  direction: 'LR' | 'TB',
  regionFilter: string
) {
  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 38 : 44,
    ranksep: direction === 'LR' ? 88 : 74,
    marginx: 32,
    marginy: 32,
  })

  const includedRegions = world.regions.filter(r => regionFilter === 'all' || r.id === regionFilter)
  const includedIds = new Set(includedRegions.flatMap(r => r.nodes.map(n => n.id)))

  includedRegions.forEach(region => {
    region.nodes.forEach(node => {
      graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
    })
  })

  const activeEdges = world.edges.filter(e => includedIds.has(e.source) && includedIds.has(e.target))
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
  world: World
  activeNodeId: string | null
  onOpenNode: (node: KnowledgeNode, region: Region) => void
}

function OverviewAtlasInner({ world, activeNodeId, onOpenNode }: OverviewAtlasProps) {
  const { fitView } = useReactFlow()
  const [direction, setDirection] = useState<'LR' | 'TB'>('LR')
  const [regionFilter, setRegionFilter] = useState<string>('all')
  const [selectedId, setSelectedId] = useState<string | null>(activeNodeId)
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const focusId = hoveredId ?? selectedId

  const { positions, activeEdges, includedRegions } = useMemo(
    () => computeDagreLayout(world, direction, regionFilter),
    [world, direction, regionFilter]
  )

  const connectedToFocus = useMemo(() => {
    const set = new Set<string>()
    if (!focusId) return set
    set.add(focusId)
    for (const edge of activeEdges) {
      if (edge.source === focusId) set.add(edge.target)
      if (edge.target === focusId) set.add(edge.source)
    }
    return set
  }, [focusId, activeEdges])

  const nodes: Node<OverviewNodeData>[] = useMemo(() => {
    const list: Node<OverviewNodeData>[] = []
    includedRegions.forEach(region => {
      const regionIndex = world.regions.findIndex(r => r.id === region.id)
      region.nodes.forEach(node => {
        const position = positions.get(node.id) ?? { x: 0, y: 0 }
        const progress = world.progress[node.id]
        list.push({
          id: node.id,
          type: 'overviewNode',
          position,
          sourcePosition: direction === 'LR' ? Position.Right : Position.Bottom,
          targetPosition: direction === 'LR' ? Position.Left : Position.Top,
          data: {
            node,
            region,
            regionIndex,
            explored: Boolean(progress?.explored),
            mastered: Boolean(progress?.mastered),
            isActive: node.id === selectedId,
            isDimmed: Boolean(focusId && !connectedToFocus.has(node.id)),
            onOpen: onOpenNode,
          },
        })
      })
    })
    return list
  }, [includedRegions, world.regions, world.progress, positions, direction, selectedId, focusId, connectedToFocus, onOpenNode])

  const edges: Edge[] = useMemo(
    () =>
      activeEdges.map(edge => {
        const isRelated = Boolean(focusId && (edge.source === focusId || edge.target === focusId))
        const isDimmed = Boolean(focusId && !isRelated)
        return {
          id: `${edge.source}->${edge.target}`,
          source: edge.source,
          target: edge.target,
          sourceHandle: direction === 'TB' ? 'bottom' : undefined,
          targetHandle: direction === 'TB' ? 'top' : undefined,
          type: 'smoothstep',
          animated: isRelated,
          label: isRelated ? edge.label : undefined,
          labelStyle: { fontSize: 11, fill: 'var(--foreground)', fontWeight: 500 },
          labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.9 },
          style: {
            stroke: isRelated ? 'var(--primary)' : 'var(--muted-foreground)',
            strokeWidth: isRelated ? 2.2 : 1.25,
            strokeOpacity: isRelated ? 1 : isDimmed ? 0.14 : 0.45,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isRelated ? 'var(--primary)' : 'var(--muted-foreground)',
          },
        }
      }),
    [activeEdges, focusId, direction]
  )

  const handleFit = useCallback(() => {
    requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: 250 })
    })
  }, [fitView])

  useEffect(() => {
    handleFit()
  }, [world.id, direction, regionFilter, handleFit])

  const selectedEntry = useMemo(() => {
    if (!selectedId) return null
    for (const region of world.regions) {
      const found = region.nodes.find(n => n.id === selectedId)
      if (found) return { node: found, region }
    }
    return null
  }, [selectedId, world.regions])

  return (
    <div className="relative h-full w-full flex-1 bg-muted/20">
      {/* Top Floating Filter & Layout Toolbar */}
      <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border bg-card/95 p-1 shadow-xs backdrop-blur-xs">
          <ToggleGroup
            type="single"
            size="sm"
            value={regionFilter}
            onValueChange={val => { if (val) setRegionFilter(val) }}
            className="flex-wrap"
          >
            <ToggleGroupItem value="all" className="text-xs">全部区域</ToggleGroupItem>
            {world.regions.map((region, idx) => (
              <ToggleGroupItem key={region.id} value={region.id} className="gap-1.5 text-xs">
                <span className={cn('size-2 rounded-full', regionTone(idx).dot)} />
                {region.title}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border bg-card/95 p-1 shadow-xs backdrop-blur-xs">
          <ToggleGroup
            type="single"
            size="sm"
            value={direction}
            onValueChange={val => { if (val === 'LR' || val === 'TB') setDirection(val) }}
          >
            <ToggleGroupItem value="LR" className="text-xs">横向脉络</ToggleGroupItem>
            <ToggleGroupItem value="TB" className="text-xs">纵向层级</ToggleGroupItem>
          </ToggleGroup>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="适应画布" onClick={handleFit}>
            <Maximize2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Bottom Floating Hint / Selected Quick Open */}
      <div className="pointer-events-none absolute bottom-4 left-14 z-10 max-w-[calc(100%-13rem)]">
        <div className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-lg border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-xs backdrop-blur-xs">
          <span className="truncate">悬停或选中节点高亮连线 · 双击打开文档</span>
          {selectedEntry && (
            <Button
              type="button"
              size="xs"
              className="shrink-0"
              onClick={() => onOpenNode(selectedEntry.node, selectedEntry.region)}
            >
              查看「{selectedEntry.node.title}」
            </Button>
          )}
        </div>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={overviewNodeTypes}
        fitView
        minZoom={0.25}
        maxZoom={1.75}
        onNodeClick={(_, flowNode) => setSelectedId(flowNode.id)}
        onNodeDoubleClick={(_, flowNode) => {
          const data = flowNode.data as OverviewNodeData
          onOpenNode(data.node, data.region)
        }}
        onNodeMouseEnter={(_, flowNode) => setHoveredId(flowNode.id)}
        onNodeMouseLeave={() => setHoveredId(null)}
        onPaneClick={() => setSelectedId(null)}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          style={{ width: 132, height: 88 }}
          className="hidden rounded-lg border shadow-xs md:block"
        />
      </ReactFlow>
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
