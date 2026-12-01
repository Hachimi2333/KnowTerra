import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import type { Block } from '@/lib/api'

function Controls({ step, length, onChange }: { step: number; length: number; onChange: (step: number) => void }) {
  return (
    <div className="lab-controls">
      <Button type="button" size="icon" variant="outline" aria-label="重置演示" onClick={() => onChange(0)}><RotateCcw /></Button>
      <Slider aria-label="演示进度" min={0} max={length - 1} step={1} value={[step]} onValueChange={([value]) => onChange(value)} />
      <span>{step + 1}/{length}</span>
      <Button type="button" size="icon" variant="outline" aria-label="上一步" disabled={step === 0} onClick={() => onChange(step - 1)}><ChevronLeft /></Button>
      <Button type="button" size="icon" variant="outline" aria-label="下一步" disabled={step === length - 1} onClick={() => onChange(step + 1)}><ChevronRight /></Button>
    </div>
  )
}

function Choice({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return <Button type="button" size="sm" variant={selected ? 'default' : 'outline'} aria-pressed={selected} onClick={onClick}>{children}</Button>
}

type StepContent = Extract<Block, { type: 'steps' | 'diagram' }>

export function GuidedDiagram({ block }: { block: StepContent }) {
  const items = block.type === 'steps' ? block.steps : block.items
  const isFlow = block.type === 'steps' || block.layout === 'flow'
  const [selected, setSelected] = useState(0)
  return (
    <div className="lab guided-lab">
      <div className={`guided-items ${isFlow ? 'is-flow' : ''}`} aria-label={isFlow ? '流程图' : '对照图'}>
        {items.map((item, index) => (
          <div key={index}>
            <Choice selected={selected === index} onClick={() => setSelected(index)}>
              {isFlow && <span className="guided-number">{index + 1}</span>}{item.title}
            </Choice>
            {isFlow && index < items.length - 1 && <ChevronRight size={14} aria-hidden="true" />}
          </div>
        ))}
      </div>
      <div className="guided-explanation" aria-live="polite"><strong>{items[selected].title}</strong><p>{items[selected].text}</p></div>
      {isFlow && <Controls step={selected} length={items.length} onChange={setSelected} />}
    </div>
  )
}

const treePoints = [
  { value: 4, x: 140, y: 24 }, { value: 2, x: 73, y: 67 }, { value: 6, x: 207, y: 67 },
  { value: 1, x: 40, y: 111 }, { value: 3, x: 106, y: 111 }, { value: 5, x: 174, y: 111 }, { value: 7, x: 240, y: 111 },
]
const traversals = { 中序: [1, 2, 3, 4, 5, 6, 7], 先序: [4, 2, 1, 3, 6, 5, 7], 后序: [1, 3, 2, 5, 7, 6, 4] }
const orderNotes = { 中序: '左子树 → 根 → 右子树', 先序: '根 → 左子树 → 右子树', 后序: '左子树 → 右子树 → 根' }

function TreeLab({ search }: { search: boolean }) {
  const [mode, setMode] = useState<keyof typeof traversals>('中序')
  const [target, setTarget] = useState(5)
  const [step, setStep] = useState(0)
  const searchPath = [4, ...(target < 4 ? [2] : target > 4 ? [6] : []), ...([1, 3, 5, 7].includes(target) ? [target] : [])]
  const order = search ? searchPath : traversals[mode]
  const visited = order.slice(0, step)
  const active = visited.at(-1)
  const done = step === order.length
  const note = search
    ? step === 0 ? '从根节点开始，每次比较目标和当前值。'
      : done ? `找到目标 ${target}。本次比较了 ${step} 个节点。`
      : `${target} ${target < active! ? '小于' : '大于'} ${active}，下一步进入${target < active! ? '左' : '右'}子树。`
    : step === 0 ? orderNotes[mode] : `${done ? '遍历完成' : `记录节点 ${active}`} · 共记录 ${step} 个值`
  return (
    <div className="lab">
      <div className="lab-options">{search ? <>
        <span>目标键</span>{[1, 3, 4, 5, 7].map(value => <Choice key={value} selected={target === value} onClick={() => { setTarget(value); setStep(0) }}>{value}</Choice>)}
      </> : (Object.keys(traversals) as Array<keyof typeof traversals>).map(value => (
        <Choice key={value} selected={mode === value} onClick={() => { setMode(value); setStep(0) }}>{value}</Choice>
      ))}</div>
      <svg className="lab-svg" viewBox="0 0 280 132" role="img" aria-label="七个节点的二叉搜索树">
        {treePoints.slice(1).map((point, index) => {
          const parent = treePoints[Math.floor(index / 2)]
          return <line key={point.value} x1={parent.x} y1={parent.y} x2={point.x} y2={point.y} />
        })}
        {treePoints.map(point => <g key={point.value} className={point.value === active ? 'active' : visited.includes(point.value) ? 'visited' : ''}>
          <circle cx={point.x} cy={point.y} r={15} /><text x={point.x} y={point.y}>{point.value}</text>
        </g>)}
      </svg>
      <div className="lab-result" aria-live="polite"><span>{search ? '比较路径' : '输出序列'}</span><strong>{visited.join(' → ') || '等待开始'}</strong></div>
      <p className="lab-note">{note}</p>
      <Controls step={step} length={order.length + 1} onChange={setStep} />
    </div>
  )
}

function ListLab({ linked }: { linked: boolean }) {
  const values = [10, 20, 30, 40, 50]
  const [index, setIndex] = useState(0)
  const [step, setStep] = useState(0)
  const current = linked ? step - 1 : step ? index : -1
  return (
    <div className="lab">
      <div className="lab-options"><span>目标下标</span>{values.map((_, value) => (
        <Choice key={value} selected={index === value} onClick={() => { setIndex(value); setStep(0) }}>{value}</Choice>
      ))}</div>
      <div className="cell-strip" aria-label={linked ? '链表中的值' : '数组中的值'}>
        {values.map((value, position) => <div key={value}><span className={position === current ? 'active' : linked && position < current ? 'visited' : ''}>{value}</span><small>{linked ? `节点 ${position}` : 1000 + position * 4}</small></div>)}
      </div>
      <p className="lab-note" aria-live="polite">{step === 0 ? linked ? '从头节点开始，沿后继引用逐个访问。' : '每个元素占 4 字节。选一个下标，再执行读取。'
        : linked ? current === index ? `读取 ${values[current]}，共访问 ${step} 个节点。` : `访问第 ${current} 个节点，再沿后继引用前进。`
        : `1000 + 4 × ${index} = ${1000 + index * 4}，直接读取 ${values[index]}。`}</p>
      <Controls step={step} length={linked ? index + 2 : 2} onChange={setStep} />
    </div>
  )
}

function BufferLab({ queue }: { queue: boolean }) {
  const [items, setItems] = useState(['A', 'B', 'C'])
  const [draft, setDraft] = useState('')
  const [removed, setRemoved] = useState('')
  const endLabel = queue ? '队首' : '栈顶'
  return (
    <div className="lab">
      <div className="cell-strip" aria-label={queue ? '队列中的值' : '栈中的值'}>
        {items.length ? items.map((item, index) => <div key={index}><span className={index === (queue ? 0 : items.length - 1) ? 'active' : ''}>{item}</span><small>{index === (queue ? 0 : items.length - 1) ? endLabel : '　'}</small></div>) : <p>现在是空的</p>}
      </div>
      <form className="buffer-controls" onSubmit={event => {
        event.preventDefault()
        const value = draft.trim()
        if (!value || items.length >= 5) return
        setItems([...items, value])
        setDraft('')
        setRemoved('')
      }}>
        <Input aria-label="要加入的值" placeholder="如 D" maxLength={3} value={draft} onChange={event => setDraft(event.target.value)} />
        <Button size="sm" disabled={items.length >= 5 || !draft.trim()}>{queue ? '入队' : '压栈'}</Button>
        <Button type="button" size="sm" variant="outline" disabled={!items.length} onClick={() => {
          setRemoved(queue ? items[0] : items[items.length - 1])
          setItems(queue ? items.slice(1) : items.slice(0, -1))
        }}>{queue ? '出队' : '弹栈'}</Button>
        <Button type="button" size="icon" variant="outline" aria-label="重置演示" onClick={() => { setItems(['A', 'B', 'C']); setDraft(''); setRemoved('') }}><RotateCcw /></Button>
      </form>
      <p className="lab-note" aria-live="polite">{removed ? `从${endLabel}取出了 ${removed}。` : `观察下一次取出的值总在${endLabel}。`}</p>
    </div>
  )
}

const graphPoints = { A: [42, 68], B: [109, 30], C: [109, 106], D: [187, 30], E: [187, 106], F: [240, 68] }
type Vertex = keyof typeof graphPoints
const graphEdges: Array<[Vertex, Vertex]> = [['A', 'B'], ['A', 'C'], ['B', 'D'], ['B', 'E'], ['C', 'E'], ['D', 'F'], ['E', 'F']]
const vertices = Object.keys(graphPoints) as Vertex[]

function neighbors(vertex: Vertex) {
  return graphEdges.flatMap(([from, to]) => from === vertex ? [to] : to === vertex ? [from] : []).sort()
}

function graphFrames(start: Vertex, mode: 'BFS' | 'DFS') {
  const frames: Array<{ order: Vertex[]; frontier: Vertex[] }> = [{ order: [], frontier: [start] }]
  const frontier = [start]
  const order: Vertex[] = []
  while (frontier.length) {
    const next = (mode === 'BFS' ? frontier.shift() : frontier.pop())!
    if (order.includes(next)) continue
    order.push(next)
    const adjacent = neighbors(next).filter(vertex => !order.includes(vertex))
    frontier.push(...(mode === 'BFS' ? adjacent.filter(vertex => !frontier.includes(vertex)) : adjacent.reverse()))
    frames.push({ order: [...order], frontier: (mode === 'BFS' ? [...frontier] : [...frontier].reverse()).filter(vertex => !order.includes(vertex)) })
  }
  return frames
}

function GraphLab({ id }: { id: string }) {
  const inspect = id === 'graph' || id === 'adjacency'
  const [mode, setMode] = useState<'BFS' | 'DFS'>(id === 'dfs' ? 'DFS' : 'BFS')
  const [start, setStart] = useState<Vertex>('A')
  const [step, setStep] = useState(0)
  const frames = graphFrames(start, mode)
  const { order, frontier } = frames[step]
  const active = inspect ? start : order.at(-1)
  const adjacent = inspect ? neighbors(start) : order.slice(0, -1)
  return (
    <div className="lab">
      {!inspect && <div className="lab-options">{(['BFS', 'DFS'] as const).map(value => (
        <Choice key={value} selected={value === mode} onClick={() => { setMode(value); setStep(0) }}>{value}</Choice>
      ))}</div>}
      <div className="lab-options"><span>{inspect ? '选择顶点' : '选择起点'}</span>{vertices.map(value => (
        <Choice key={value} selected={value === start} onClick={() => { setStart(value); setStep(0) }}>{value}</Choice>
      ))}</div>
      <svg className="lab-svg" viewBox="0 0 280 136" role="img" aria-label="由 A 到 F 六个顶点组成的无向图">
        {graphEdges.map(([from, to]) => <line key={from + to} x1={graphPoints[from][0]} y1={graphPoints[from][1]} x2={graphPoints[to][0]} y2={graphPoints[to][1]}
          className={inspect && (from === start || to === start) ? 'edge-active' : ''} />)}
        {vertices.map(vertex => <g key={vertex} className={vertex === active ? 'active' : adjacent.includes(vertex) ? 'visited' : ''}>
          <circle cx={graphPoints[vertex][0]} cy={graphPoints[vertex][1]} r={15} /><text x={graphPoints[vertex][0]} y={graphPoints[vertex][1]}>{vertex}</text>
        </g>)}
      </svg>
      <div className="lab-result" aria-live="polite"><span>{inspect ? `${start} 的邻居` : '访问顺序'}</span><strong>{(inspect ? adjacent : order).join(' → ') || '等待开始'}</strong></div>
      <p className="lab-note">{inspect ? '图中高亮的是与所选顶点直接相连的顶点和边。' : `${mode === 'BFS' ? '待访问队列' : '待处理栈（顶端在前）'} · ${frontier.join('、') || '为空'}`}</p>
      {!inspect && <Controls step={step} length={frames.length} onChange={setStep} />}
    </div>
  )
}

type SortFrame = { values: number[]; active: number[]; note: string }
function sortFrames(id: string, input: number[]) {
  const values = [...input]
  const frames: SortFrame[] = [{ values: [...values], active: [], note: '从这组输入开始。点击下一步查看每次操作的结果。' }]
  const record = (active: number[], note: string) => frames.push({ values: [...values], active, note })
  if (id === 'insertion') {
    for (let i = 1; i < values.length; i++) {
      const next = values[i]
      let j = i
      while (j > 0 && values[j - 1] > next) { values[j] = values[j - 1]; j-- }
      values[j] = next
      record([j, i], `把 ${next} 插入已排序前缀的下标 ${j}。前 ${i + 1} 个元素已经有序。`)
    }
  } else if (id === 'merge') {
    const merge = (start: number, end: number) => {
      if (end - start < 2) return
      const middle = Math.floor((start + end) / 2)
      merge(start, middle)
      merge(middle, end)
      const left = values.slice(start, middle)
      const right = values.slice(middle, end)
      let a = 0
      let b = 0
      for (let i = start; i < end; i++) values[i] = b >= right.length || (a < left.length && left[a] <= right[b]) ? left[a++] : right[b++]
      record(Array.from({ length: end - start }, (_, index) => start + index), `合并 [${left.join(', ')}] 和 [${right.join(', ')}]。`)
    }
    merge(0, values.length)
  } else {
    const quick = (start: number, end: number) => {
      if (start >= end) return
      const pivot = values[end]
      let border = start
      for (let i = start; i < end; i++) {
        if (values[i] < pivot) {
          ;[values[border], values[i]] = [values[i], values[border]]
          border++
        }
      }
      ;[values[border], values[end]] = [values[end], values[border]]
      record([border], `以 ${pivot} 为枢轴完成当前划分。它位于下标 ${border}，两侧还可能无序。`)
      quick(start, border - 1)
      quick(border + 1, end)
    }
    quick(0, values.length - 1)
  }
  return frames
}

function SortLab({ id }: { id: string }) {
  const [reversed, setReversed] = useState(false)
  const [step, setStep] = useState(0)
  const frames = sortFrames(id, reversed ? [6, 5, 4, 3, 2, 1] : [4, 2, 5, 1, 6, 3])
  const frame = frames[step]
  return (
    <div className="lab">
      <div className="lab-options"><Choice selected={!reversed} onClick={() => { setReversed(false); setStep(0) }}>混合输入</Choice>
        <Choice selected={reversed} onClick={() => { setReversed(true); setStep(0) }}>逆序输入</Choice></div>
      <div className="sort-bars" aria-label="柱状排序图">{frame.values.map((value, index) => (
        <div key={index}><span className={frame.active.includes(index) ? 'active' : ''} style={{ height: 18 + value * 12 }}>{value}</span></div>
      ))}</div>
      <p className="lab-note" aria-live="polite">{frame.note}{step === frames.length - 1 && ' 整段已排序。'}</p>
      <Controls step={step} length={frames.length} onChange={setStep} />
    </div>
  )
}

function StabilityLab() {
  const [mode, setMode] = useState<'original' | 'stable' | 'changed'>('original')
  const names = mode === 'original' ? ['3·A', '1·C', '3·B', '2·D'] : mode === 'stable' ? ['1·C', '2·D', '3·A', '3·B'] : ['1·C', '2·D', '3·B', '3·A']
  return (
    <div className="lab">
      <div className="lab-options">
        <Choice selected={mode === 'original'} onClick={() => setMode('original')}>原始输入</Choice>
        <Choice selected={mode === 'stable'} onClick={() => setMode('stable')}>保序结果</Choice>
        <Choice selected={mode === 'changed'} onClick={() => setMode('changed')}>换序结果</Choice>
      </div>
      <div className="cell-strip">{names.map(value => <div key={value}><span className={value.startsWith('3') ? 'active' : ''}>{value}</span></div>)}</div>
      <p className="lab-note" aria-live="polite">{mode === 'original' ? '只按数字排序，观察同为 3 的 A 和 B。' : mode === 'stable' ? 'A 仍然在 B 前，保留了原有顺序。' : '数字仍然有序，但 B 跑到了 A 前面。'}</p>
    </div>
  )
}

export const builtInLabs: Record<string, string> = {
  array: '数组地址计算', list: '沿引用访问链表', stack: '栈的压入与弹出', queue: '队列的加入与取出',
  'binary-tree': '用三种顺序读同一棵树', bst: '查找一个键', inorder: '亲手遍历一棵树', 'ordered-keys': '检查输出顺序',
  graph: '查看直接相连的顶点', adjacency: '从图读出邻接表', bfs: '观察队列如何变化', dfs: '比较深入与逐层访问',
  insertion: '逐步插入有序前缀', merge: '观察分段合并', quick: '观察枢轴与划分', stability: '比较同值元素的顺序',
}

export function BuiltInLab({ id }: { id: string }) {
  if (id === 'array' || id === 'list') return <ListLab linked={id === 'list'} />
  if (id === 'queue' || id === 'stack') return <BufferLab queue={id === 'queue'} />
  if (['binary-tree', 'bst', 'inorder', 'ordered-keys'].includes(id)) return <TreeLab search={id === 'bst'} />
  if (['graph', 'adjacency', 'dfs', 'bfs'].includes(id)) return <GraphLab id={id} />
  if (id === 'stability') return <StabilityLab />
  if (['insertion', 'merge', 'quick'].includes(id)) return <SortLab id={id} />
  return null
}
