import dagre from '@dagrejs/dagre'
import {
  Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap,
  Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import { Crosshair, Maximize2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { KnowledgeNode, NodeProgress, Region, World } from '@/lib/api'
import { DocumentCard } from './DocumentCard'
import { builtInLabs } from './labs/BuiltInLab'

const CARD_WIDTH = 680

function estimateCardHeight(node: KnowledgeNode, isExample: boolean): number {
  let height = 240
  for (const block of node.blocks) {
    if (block.type === 'text' && block.text.trim() === node.summary.trim()) continue
    if (block.type === 'steps' || block.type === 'diagram') {
      height += 360
    } else if (block.type === 'formula') {
      height += 230
    } else {
      height += 140 + Math.ceil(block.text.length / 42) * 28
    }
  }
  if (isExample && builtInLabs[node.id]) {
    height += 460
  }
  height += node.quiz ? 400 : 140
  return height
}

interface DocumentNodeData extends Record<string, unknown> {
  world: World
  region: Region
  regionIndex: number
  node: KnowledgeNode
  isFocused: boolean
  onFocus: (node: KnowledgeNode, region: Region) => void
  onMeasure: (nodeId: string, height: number) => void
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
}

function DocumentFlowNode({ data }: NodeProps<Node<DocumentNodeData>>) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const { id } = data.node
  const { onMeasure } = data

  useEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    const report = () => {
      const h = el.offsetHeight
      if (h > 0) onMeasure(id, h)
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [id, onMeasure])

  return (
    <div
      ref={wrapperRef}
      className="pointer-events-auto w-[680px] select-text"
      onClick={() => {
        if (!data.isFocused) {
          data.onFocus(data.node, data.region)
        }
      }}
    >
      <Handle type="target" position={Position.Left} className="size-2.5! border-background! bg-muted-foreground!" />
      <Handle type="target" position={Position.Top} id="top" className="size-2.5! border-background! bg-muted-foreground!" />

      <DocumentCard
        world={data.world}
        region={data.region}
        regionIndex={data.regionIndex}
        node={data.node}
        isFocused={data.isFocused}
        onSource={data.onSource}
        onProgress={data.onProgress}
      />

      <Handle type="source" position={Position.Right} className="size-2.5! border-background! bg-muted-foreground!" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="size-2.5! border-background! bg-muted-foreground!" />
    </div>
  )
}

const documentNodeTypes = { documentNode: DocumentFlowNode }

function computeDocumentLayout(world: World, measuredHeights: Record<string, number>) {
  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: 'LR',
    nodesep: 120,
    ranksep: 160,
    marginx: 64,
    marginy: 64,
  })

  const allEntries: Array<{ node: KnowledgeNode; region: Region; regionIndex: number; height: number }> = []
  world.regions.forEach((region, regionIndex) => {
    region.nodes.forEach(node => {
      const baseHeight = measuredHeights[node.id] ?? estimateCardHeight(node, world.format === 'example')
      const layoutHeight = baseHeight + 24
      allEntries.push({ node, region, regionIndex, height: layoutHeight })
      graph.setNode(node.id, { width: CARD_WIDTH, height: layoutHeight })
    })
  })

  const nodeIds = new Set(allEntries.map(entry => entry.node.id))
  const edges = world.edges.filter(edge => nodeIds.has(edge.source) && nodeIds.has(edge.target))
  edges.forEach(edge => {
    graph.setEdge(edge.source, edge.target)
  })

  dagre.layout(graph)

  const positions = new Map<string, { x: number; y: number; height: number }>()
  for (const entry of allEntries) {
    const pos = graph.node(entry.node.id)
    if (pos) {
      positions.set(entry.node.id, {
        x: pos.x - CARD_WIDTH / 2,
        y: pos.y - entry.height / 2,
        height: entry.height,
      })
    }
  }

  return { positions, edges, allEntries }
}

interface DocumentCanvasProps {
  world: World
  activeNodeId: string | null
  focusTick: number
  onSelectNode: (node: KnowledgeNode, region: Region) => void
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
}

function DocumentCanvasInner({
  world,
  activeNodeId,
  focusTick,
  onSelectNode,
  onSource,
  onProgress,
}: DocumentCanvasProps) {
  const { setCenter, fitView } = useReactFlow()
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({})
  const pendingFocusRef = useRef<{ nodeId: string | null; duration: number; until: number } | null>(null)
  const lastWorldRef = useRef<string | null>(null)
  const lastTickRef = useRef<number | null>(null)

  const handleMeasure = useCallback((nodeId: string, height: number) => {
    setMeasuredHeights(prev => {
      const existing = prev[nodeId]
      if (existing !== undefined && Math.abs(existing - height) <= 4) return prev
      return { ...prev, [nodeId]: height }
    })
  }, [])

  useEffect(() => {
    setMeasuredHeights({})
  }, [world.id])

  useEffect(() => {
    const worldChanged = lastWorldRef.current !== world.id
    const tickChanged = lastTickRef.current !== focusTick
    if (!worldChanged && !tickChanged) return
    lastWorldRef.current = world.id
    lastTickRef.current = focusTick
    pendingFocusRef.current = {
      nodeId: activeNodeId,
      duration: worldChanged ? 0 : 320,
      until: Date.now() + 600,
    }
  }, [world.id, focusTick, activeNodeId])

  const { positions, edges, allEntries } = useMemo(
    () => computeDocumentLayout(world, measuredHeights),
    [world, measuredHeights]
  )

  const allMeasured = allEntries.length > 0 && allEntries.every(entry => measuredHeights[entry.node.id] !== undefined)

  const focusNode = useCallback(
    (nodeId: string | null, duration = 320) => {
      const targetId = nodeId ?? allEntries[0]?.node.id
      if (!targetId) return
      const box = positions.get(targetId)
      if (!box) return
      const centerX = box.x + CARD_WIDTH / 2
      const centerY = box.y + Math.min(box.height * 0.5, 320)
      requestAnimationFrame(() => {
        void setCenter(centerX, centerY, { zoom: 0.86, duration })
      })
    },
    [allEntries, positions, setCenter]
  )

  useEffect(() => {
    if (!allMeasured || !pendingFocusRef.current) return
    const pending = pendingFocusRef.current
    focusNode(pending.nodeId ?? activeNodeId, pending.duration)
    if (Date.now() > pending.until) {
      pendingFocusRef.current = null
    } else {
      pending.duration = 0
    }
  }, [allMeasured, positions, activeNodeId, focusNode])

  const flowNodes: Node<DocumentNodeData>[] = useMemo(
    () =>
      allEntries.map(({ node, region, regionIndex }) => ({
        id: node.id,
        type: 'documentNode',
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        data: {
          world,
          region,
          regionIndex,
          node,
          isFocused: node.id === activeNodeId,
          onFocus: onSelectNode,
          onMeasure: handleMeasure,
          onSource,
          onProgress,
        },
      })),
    [allEntries, positions, world, activeNodeId, onSelectNode, handleMeasure, onSource, onProgress]
  )

  const flowEdges: Edge[] = useMemo(
    () =>
      edges.map(edge => {
        const isRelated = Boolean(activeNodeId && (edge.source === activeNodeId || edge.target === activeNodeId))
        return {
          id: `${edge.source}->${edge.target}`,
          source: edge.source,
          target: edge.target,
          type: 'smoothstep',
          animated: isRelated,
          label: edge.label,
          labelStyle: { fontSize: 11, fill: 'var(--foreground)', fontWeight: 500 },
          labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.92 },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 4,
          style: {
            stroke: isRelated ? 'var(--primary)' : 'var(--muted-foreground)',
            strokeWidth: isRelated ? 2.5 : 1.5,
            strokeOpacity: isRelated ? 1 : 0.55,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isRelated ? 'var(--primary)' : 'var(--muted-foreground)',
          },
        }
      }),
    [edges, activeNodeId]
  )

  return (
    <div className="relative h-full w-full flex-1 bg-muted/20">
      <Card className="pointer-events-auto absolute top-4 right-4 z-10 flex-row items-center gap-1 p-1 shadow-xs">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => focusNode(activeNodeId, 320)}
          className="gap-1.5"
        >
          <Crosshair className="size-3.5" />
          <span>定位当前</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => void fitView({ padding: 0.12, duration: 320 })}
          className="gap-1.5"
        >
          <Maximize2 className="size-3.5" />
          <span>全览画布</span>
        </Button>
      </Card>

      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={documentNodeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        minZoom={0.12}
        maxZoom={1.5}
        onMoveStart={event => {
          if (event) pendingFocusRef.current = null
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          style={{ width: 144, height: 96 }}
          className="hidden rounded-lg border shadow-xs md:block"
        />
      </ReactFlow>
    </div>
  )
}

export function DocumentCanvas(props: DocumentCanvasProps) {
  return (
    <ReactFlowProvider>
      <DocumentCanvasInner {...props} />
    </ReactFlowProvider>
  )
}
