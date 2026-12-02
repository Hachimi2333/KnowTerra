import dagre from '@dagrejs/dagre'
import {
  Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap,
  Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import { CheckCircle2, Circle, CircleHelp, Maximize2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { KnowledgeNode, Project, Region } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'

const NODE_WIDTH = 228
const NODE_HEIGHT = 76

interface TechNodeData extends Record<string, unknown> {
  node: KnowledgeNode
  region: Region
  regionIndex: number
  explored: boolean
  mastered: boolean
  isActive: boolean
  isDimmed: boolean
}

function TechTreeNodeCard({ data }: NodeProps<Node<TechNodeData>>) {
  const tone = regionTone(data.regionIndex)
  return (
    <Card
      className={cn(
        'w-[228px] cursor-pointer gap-1.5 border-l-4 py-2.5 shadow-xs transition-all duration-150',
        tone.border,
        data.isActive && 'border-primary ring-2 ring-ring/50 shadow-md',
        data.isDimmed ? 'opacity-30' : 'opacity-100 hover:shadow-md'
      )}
    >
      <Handle type="target" position={Position.Left} className="size-2! border-background! bg-muted-foreground!" />
      <Handle type="target" position={Position.Top} id="top" className="size-2! border-background! bg-muted-foreground!" />
      <CardContent className="space-y-1.5 px-3">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className={cn('max-w-[155px] truncate text-[10px]', tone.badge)}>
            {data.region.title}
          </Badge>
          {data.explored ? (
            <CheckCircle2 className="size-3.5 shrink-0 text-primary" aria-label={data.mastered ? '已掌握' : '已探索'} />
          ) : data.node.quiz ? (
            <CircleHelp className="size-3.5 shrink-0 text-muted-foreground" aria-label="测验" />
          ) : (
            <Circle className="size-3 shrink-0 text-muted-foreground/60" />
          )}
        </div>
        <div className="truncate text-sm font-semibold leading-tight text-foreground">
          {data.node.title}
        </div>
      </CardContent>
      <Handle type="source" position={Position.Right} className="size-2! border-background! bg-muted-foreground!" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="size-2! border-background! bg-muted-foreground!" />
    </Card>
  )
}

const techNodeTypes = { techNode: TechTreeNodeCard }

function computeTechTreeLayout(
  project: Project,
  direction: 'LR' | 'TB',
  regionFilter: string
) {
  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 32 : 36,
    ranksep: direction === 'LR' ? 84 : 68,
    marginx: 32,
    marginy: 32,
  })

  const includedRegions = project.regions.filter(r => regionFilter === 'all' || r.id === regionFilter)
  const includedIds = new Set(includedRegions.flatMap(r => r.nodes.map(n => n.id)))

  includedRegions.forEach(region => {
    region.nodes.forEach(node => {
      graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
    })
  })

  const activeEdges = project.edges.filter(e => includedIds.has(e.source) && includedIds.has(e.target))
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
  onOpenNode: (node: KnowledgeNode, region: Region) => void
}

function OverviewAtlasInner({ project, activeNodeId, onOpenNode }: OverviewAtlasProps) {
  const { fitView } = useReactFlow()
  const [direction, setDirection] = useState<'LR' | 'TB'>('LR')
  const [regionFilter, setRegionFilter] = useState<string>('all')
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const focusId = hoveredId ?? activeNodeId

  useEffect(() => {
    setRegionFilter('all')
    setHoveredId(null)
  }, [project.id])

  const { positions, activeEdges, includedRegions } = useMemo(
    () => computeTechTreeLayout(project, direction, regionFilter),
    [project, direction, regionFilter]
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

  const nodes: Node<TechNodeData>[] = useMemo(() => {
    const list: Node<TechNodeData>[] = []
    includedRegions.forEach(region => {
      const regionIndex = project.regions.findIndex(r => r.id === region.id)
      region.nodes.forEach(node => {
        const position = positions.get(node.id) ?? { x: 0, y: 0 }
        const progress = project.progress[node.id]
        list.push({
          id: node.id,
          type: 'techNode',
          position,
          sourcePosition: direction === 'LR' ? Position.Right : Position.Bottom,
          targetPosition: direction === 'LR' ? Position.Left : Position.Top,
          data: {
            node,
            region,
            regionIndex,
            explored: Boolean(progress?.explored),
            mastered: Boolean(progress?.mastered),
            isActive: node.id === activeNodeId,
            isDimmed: Boolean(hoveredId && !connectedToFocus.has(node.id)),
          },
        })
      })
    })
    return list
  }, [includedRegions, project.regions, project.progress, positions, direction, activeNodeId, hoveredId, connectedToFocus])

  const edges: Edge[] = useMemo(
    () =>
      activeEdges.map(edge => {
        const isRelated = Boolean(focusId && (edge.source === focusId || edge.target === focusId))
        const isDimmed = Boolean(hoveredId && !isRelated)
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
          labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.92 },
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
    [activeEdges, focusId, hoveredId, direction]
  )

  const handleFit = useCallback(() => {
    requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: 240 })
    })
  }, [fitView])

  useEffect(() => {
    handleFit()
  }, [project.id, direction, regionFilter, handleFit])

  return (
    <div className="relative h-full w-full flex-1 bg-muted/20">
      <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex flex-wrap items-center justify-between gap-2">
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
          <Button type="button" variant="ghost" size="icon-sm" aria-label="适应画布" onClick={handleFit}>
            <Maximize2 className="size-3.5" />
          </Button>
        </Card>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={techNodeTypes}
        fitView
        minZoom={0.25}
        maxZoom={1.75}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onNodeClick={(_, flowNode) => {
          const data = flowNode.data as TechNodeData
          onOpenNode(data.node, data.region)
        }}
        onNodeMouseEnter={(_, flowNode) => setHoveredId(flowNode.id)}
        onNodeMouseLeave={() => setHoveredId(null)}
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
