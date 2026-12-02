import { useMemo, useState } from 'react'
import {
  Handle, MarkerType, Position, ReactFlow, ReactFlowProvider,
  type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { StepControls } from './StepControls'

type VertexNodeData = {
  label: string
  state: 'default' | 'visited' | 'active'
  clickable?: boolean
}

function LabVertexNode({ data }: NodeProps<Node<VertexNodeData>>) {
  return (
    <div
      className={cn(
        'flex size-10 items-center justify-center rounded-full border-2 text-sm font-semibold shadow-xs transition-colors',
        data.clickable && 'cursor-pointer hover:ring-2 hover:ring-ring/50',
        data.state === 'active'
          ? 'border-primary bg-primary text-primary-foreground'
          : data.state === 'visited'
            ? 'border-primary/60 bg-secondary text-secondary-foreground'
            : 'border-border bg-card text-card-foreground'
      )}
    >
      <Handle type="target" position={Position.Top} className="opacity-0!" />
      <Handle type="target" position={Position.Left} id="l" className="opacity-0!" />
      <span>{data.label}</span>
      <Handle type="source" position={Position.Bottom} className="opacity-0!" />
      <Handle type="source" position={Position.Right} id="r" className="opacity-0!" />
    </div>
  )
}

const nodeTypes = { labVertex: LabVertexNode }

const TREE_LAYOUT = [
  { value: 4, x: 180, y: 10 },
  { value: 2, x: 90, y: 80 },
  { value: 6, x: 270, y: 80 },
  { value: 1, x: 45, y: 150 },
  { value: 3, x: 135, y: 150 },
  { value: 5, x: 225, y: 150 },
  { value: 7, x: 315, y: 150 },
]

const TRAVERSALS = {
  中序: [1, 2, 3, 4, 5, 6, 7],
  先序: [4, 2, 1, 3, 6, 5, 7],
  后序: [1, 3, 2, 5, 7, 6, 4],
} as const

const ORDER_NOTES = {
  中序: '左子树 → 根 → 右子树',
  先序: '根 → 左子树 → 右子树',
  后序: '左子树 → 右子树 → 根',
} as const

function TreeLabInner({ search }: { search: boolean }) {
  const [mode, setMode] = useState<keyof typeof TRAVERSALS>('中序')
  const [target, setTarget] = useState(5)
  const [step, setStep] = useState(0)

  const searchPath = [
    4,
    ...(target < 4 ? [2] : target > 4 ? [6] : []),
    ...([1, 3, 5, 7].includes(target) ? [target] : []),
  ]
  const order = search ? searchPath : TRAVERSALS[mode]
  const visited = order.slice(0, step)
  const active = visited.at(-1)
  const done = step === order.length

  const note = search
    ? step === 0
      ? '从根节点 4 开始，每次比较目标键与当前节点的值。'
      : done
        ? `找到目标 ${target}，本次共比较 ${step} 个节点。`
        : `${target} ${target < active! ? '小于' : '大于'} ${active}，下一步进入${target < active! ? '左' : '右'}子树。`
    : step === 0
      ? ORDER_NOTES[mode]
      : `${done ? '遍历完成' : `记录节点 ${active}`} · 已记录 ${step} / ${order.length} 个值`

  const nodes: Node<VertexNodeData>[] = useMemo(
    () =>
      TREE_LAYOUT.map(pt => ({
        id: String(pt.value),
        type: 'labVertex',
        position: { x: pt.x, y: pt.y },
        data: {
          label: String(pt.value),
          state: pt.value === active ? 'active' : visited.includes(pt.value) ? 'visited' : 'default',
          clickable: search && [1, 3, 4, 5, 7].includes(pt.value),
        },
      })),
    [active, visited, search]
  )

  const edges: Edge[] = useMemo(
    () =>
      TREE_LAYOUT.slice(1).map((pt, index) => {
        const parent = TREE_LAYOUT[Math.floor(index / 2)]
        const highlight = visited.includes(parent.value) && visited.includes(pt.value)
        return {
          id: `${parent.value}-${pt.value}`,
          source: String(parent.value),
          target: String(pt.value),
          type: 'straight',
          style: {
            stroke: highlight ? 'var(--primary)' : 'var(--border)',
            strokeWidth: highlight ? 2.5 : 1.5,
          },
          markerEnd: search && highlight ? { type: MarkerType.ArrowClosed, color: 'var(--primary)' } : undefined,
        }
      }),
    [visited, search]
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {search ? (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">目标键</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={String(target)}
              onValueChange={val => {
                if (val) {
                  setTarget(Number(val))
                  setStep(0)
                }
              }}
            >
              {[1, 3, 4, 5, 7].map(val => (
                <ToggleGroupItem key={val} value={String(val)}>{val}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">遍历顺序</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={mode}
              onValueChange={val => {
                if (val === '中序' || val === '先序' || val === '后序') {
                  setMode(val)
                  setStep(0)
                }
              }}
            >
              {(Object.keys(TRAVERSALS) as Array<keyof typeof TRAVERSALS>).map(m => (
                <ToggleGroupItem key={m} value={m}>{m}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
      </div>

      <div className="h-[210px] w-full rounded-lg border bg-muted/20">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          zoomOnScroll={false}
          panOnScroll={false}
          panOnDrag={false}
          zoomOnPinch={false}
          zoomOnDoubleClick={false}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          onNodeClick={(_, clicked) => {
            const v = Number(clicked.id)
            if (search && [1, 3, 4, 5, 7].includes(v)) {
              setTarget(v)
              setStep(0)
            }
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
        <span className="text-muted-foreground">{search ? '比较路径' : '输出序列'}</span>
        <div className="flex flex-wrap items-center gap-1 font-mono font-semibold">
          {visited.length ? (
            visited.map((val, i) => (
              <Badge key={`${val}-${i}`} variant={val === active ? 'default' : 'secondary'} className="text-xs">
                {val}
              </Badge>
            ))
          ) : (
            <span className="text-muted-foreground">等待开始</span>
          )}
        </div>
      </div>

      <Alert className="bg-muted/40">
        <AlertDescription className="text-sm text-foreground">{note}</AlertDescription>
      </Alert>

      <StepControls step={step} length={order.length + 1} onChange={setStep} />
    </div>
  )
}

const GRAPH_POINTS = {
  A: [20, 75],
  B: [130, 15],
  C: [130, 135],
  D: [250, 15],
  E: [250, 135],
  F: [360, 75],
} as const
type Vertex = keyof typeof GRAPH_POINTS
const GRAPH_EDGES: Array<[Vertex, Vertex]> = [
  ['A', 'B'], ['A', 'C'], ['B', 'D'], ['B', 'E'], ['C', 'E'], ['D', 'F'], ['E', 'F'],
]
const VERTICES = Object.keys(GRAPH_POINTS) as Vertex[]

function neighborsOf(vertex: Vertex) {
  return GRAPH_EDGES.flatMap(([from, to]) => (from === vertex ? [to] : to === vertex ? [from] : [])).sort()
}

function graphFrames(start: Vertex, mode: 'BFS' | 'DFS') {
  const frames: Array<{ order: Vertex[]; frontier: Vertex[] }> = [{ order: [], frontier: [start] }]
  const frontier: Vertex[] = [start]
  const order: Vertex[] = []
  while (frontier.length) {
    const next = (mode === 'BFS' ? frontier.shift() : frontier.pop())!
    if (order.includes(next)) continue
    order.push(next)
    const adjacent = neighborsOf(next).filter(v => !order.includes(v))
    frontier.push(...(mode === 'BFS' ? adjacent.filter(v => !frontier.includes(v)) : adjacent.reverse()))
    frames.push({
      order: [...order],
      frontier: (mode === 'BFS' ? [...frontier] : [...frontier].reverse()).filter(v => !order.includes(v)),
    })
  }
  return frames
}

function GraphLabInner({ id }: { id: string }) {
  const inspect = id === 'graph' || id === 'adjacency'
  const [mode, setMode] = useState<'BFS' | 'DFS'>(id === 'dfs' ? 'DFS' : 'BFS')
  const [start, setStart] = useState<Vertex>('A')
  const [step, setStep] = useState(0)

  const frames = useMemo(() => graphFrames(start, mode), [start, mode])
  const current = frames[Math.min(step, frames.length - 1)]
  const active = inspect ? start : current.order.at(-1)
  const adjacent = inspect ? neighborsOf(start) : current.order.slice(0, -1)

  const nodes: Node<VertexNodeData>[] = useMemo(
    () =>
      VERTICES.map(vertex => ({
        id: vertex,
        type: 'labVertex',
        position: { x: GRAPH_POINTS[vertex][0], y: GRAPH_POINTS[vertex][1] },
        data: {
          label: vertex,
          state: vertex === active ? 'active' : adjacent.includes(vertex) ? 'visited' : 'default',
          clickable: true,
        },
      })),
    [active, adjacent]
  )

  const edges: Edge[] = useMemo(
    () =>
      GRAPH_EDGES.map(([from, to]) => {
        const highlight = inspect
          ? from === start || to === start
          : current.order.includes(from) && current.order.includes(to)
        return {
          id: `${from}-${to}`,
          source: from,
          target: to,
          sourceHandle: 'r',
          targetHandle: 'l',
          type: 'straight',
          style: {
            stroke: highlight ? 'var(--primary)' : 'var(--border)',
            strokeWidth: highlight ? 2.5 : 1.5,
          },
        }
      }),
    [inspect, start, current.order]
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!inspect && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={mode}
            onValueChange={val => {
              if (val === 'BFS' || val === 'DFS') {
                setMode(val)
                setStep(0)
              }
            }}
          >
            <ToggleGroupItem value="BFS">BFS 广度优先</ToggleGroupItem>
            <ToggleGroupItem value="DFS">DFS 深度优先</ToggleGroupItem>
          </ToggleGroup>
        )}

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">{inspect ? '选择顶点' : '选择起点'}</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={start}
            onValueChange={val => {
              if (val && val in GRAPH_POINTS) {
                setStart(val as Vertex)
                setStep(0)
              }
            }}
          >
            {VERTICES.map(vertex => (
              <ToggleGroupItem key={vertex} value={vertex}>{vertex}</ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      <div className="h-[200px] w-full rounded-lg border bg-muted/20">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.22 }}
          zoomOnScroll={false}
          panOnScroll={false}
          panOnDrag={false}
          zoomOnPinch={false}
          zoomOnDoubleClick={false}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          onNodeClick={(_, clicked) => {
            if (clicked.id in GRAPH_POINTS) {
              setStart(clicked.id as Vertex)
              setStep(0)
            }
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
        <span className="text-muted-foreground">{inspect ? `${start} 的邻接顶点` : '访问顺序'}</span>
        <div className="flex flex-wrap items-center gap-1 font-mono font-semibold">
          {(inspect ? adjacent : current.order).length ? (
            (inspect ? adjacent : current.order).map((v, i) => (
              <Badge key={`${v}-${i}`} variant={v === active ? 'default' : 'secondary'} className="text-xs">
                {v}
              </Badge>
            ))
          ) : (
            <span className="text-muted-foreground">等待开始</span>
          )}
        </div>
      </div>

      <Alert className="bg-muted/40">
        <AlertDescription className="text-sm text-foreground">
          {inspect
            ? `点击任意顶点（当前 ${start}），高亮显示与其直接相连的边和邻居。`
            : `${mode === 'BFS' ? '待访问队列' : '待处理栈（顶端在前）'}：${current.frontier.join('、') || '为空'}`}
        </AlertDescription>
      </Alert>

      {!inspect && <StepControls step={step} length={frames.length} onChange={setStep} />}
    </div>
  )
}

export function GraphTreeLab({ id, kind }: { id: string; kind: 'tree' | 'graph' }) {
  return (
    <ReactFlowProvider>
      {kind === 'tree' ? <TreeLabInner search={id === 'bst'} /> : <GraphLabInner id={id} />}
    </ReactFlowProvider>
  )
}
