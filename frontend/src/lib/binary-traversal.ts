export type TreeChildren = Record<string, [string | null, string | null]>
export type Order = 'pre' | 'in' | 'post'
export type TraversalPhase = 'enter' | 'visit' | 'after_left' | 'finish' | 'check' | 'pushed' | 'processed' | 'split'
export type Tree = { root: string; children: TreeChildren }

export interface Frame {
  node: string
  action: string
  phase?: TraversalPhase
  output: string[]
  pending?: string[]
  heights?: Record<string, number>
  lists?: Array<{ name: string; values: string[] }>
}

export function ordered({ root, children }: Tree, order: Order) {
  function visit(node: string | null): string[] {
    if (node === null) return []
    const [left, right] = children[node]
    const first = visit(left)
    const second = visit(right)
    if (order === 'pre') return [node, ...first, ...second]
    if (order === 'in') return [...first, node, ...second]
    return [...first, ...second, node]
  }
  return visit(root)
}

export function recursiveFrames(tree: Tree, order: Order, mode: 'orders' | 'leaves' | 'height' | 'expression', labels: Record<string, string>) {
  const frames: Frame[] = []
  const output: string[] = []
  const heights: Record<string, number> = {}
  const label = (node: string) => Object.hasOwn(labels, node) ? labels[node] : node
  const push = (node: string, action: string, phase?: Frame['phase']) =>
    frames.push({ node, action, phase, output: [...output], heights: { ...heights } })
  function visit(node: string | null): number {
    if (node === null) return 0
    const [left, right] = tree.children[node]
    const named = label(node)
    const operator = mode === 'expression' && (left !== null || right !== null)
    const preorder = (mode === 'orders' || mode === 'expression') && order === 'pre'
    push(node, preorder ? `进入 ${named}。下一步先输出当前结点，再处理它的左子树。` :
      `进入 ${named}。先看左孩子，完成左边后回到当前结点。`, 'enter')
    if (mode === 'leaves') {
      if (left === null && right === null) {
        output.push(named)
        push(node, `访问 ${named}：左右都为空，输出叶结点。`, 'check')
      } else push(node, `检查 ${named}：至少有一个孩子，继续走子树。`, 'check')
    }
    if (mode === 'expression' && order === 'in' && operator) output.push('(')
    if ((mode === 'orders' || mode === 'expression') && order === 'pre') {
      output.push(named)
      push(node, `进入时访问 ${named}。`, 'visit')
    }
    const l = visit(left)
    if ((mode === 'orders' || mode === 'expression') && order === 'in') output.push(named)
    push(node, `左树处理完毕，回到 ${named}。${(mode === 'orders' || mode === 'expression') && order === 'in' ? '此时输出它。' : ''}`, 'after_left')
    const r = visit(right)
    const height = Math.max(l, r) + 1
    if (mode === 'height') {
      heights[node] = height
      push(node, `${named} 的高度 = max(${l}, ${r}) + 1 = ${height}。`, 'finish')
    } else {
      if ((mode === 'orders' || mode === 'expression') && order === 'post') output.push(named)
      if (mode === 'expression' && order === 'in' && operator) output.push(')')
      push(node, `从 ${named} 返回。${(mode === 'orders' || mode === 'expression') && order === 'post' ? '两侧已完成，现在输出它。' : ''}`, 'finish')
    }
    return height
  }
  visit(tree.root)
  return frames
}

export function waitingFrames(tree: Tree, order: Order, queue: boolean) {
  const frames: Frame[] = []
  const output: string[] = []
  const pending: Array<{ node: string; revisit?: boolean }> = []
  function push(node: string, action: string, phase: TraversalPhase) {
    frames.push({ node, action, phase, output: [...output], pending: pending.map(item => item.revisit ? `${item.node}（回访）` : item.node) })
  }
  if (!queue && order === 'in') {
    let current: string | null = tree.root
    while (current !== null || pending.length) {
      while (current !== null) {
        pending.push({ node: current })
        push(current, `压入 ${current}，沿左指针向下。`, 'pushed')
        current = tree.children[current][0]
      }
      const { node } = pending.pop()!
      output.push(node)
      push(node, `左侧已经处理完。弹出并输出 ${node}，再转向右孩子。`, 'processed')
      current = tree.children[node][1]
    }
    return frames
  }
  pending.push({ node: tree.root })
  push(tree.root, `把根 ${tree.root} 放入${queue ? '队列' : '栈'}。`, 'pushed')
  while (pending.length) {
    const { node, revisit } = (queue ? pending.shift() : pending.pop())!
    const [left, right] = tree.children[node]
    const postVisit = !queue && order === 'post'
    if (!postVisit || revisit) output.push(node)
    if (!revisit) {
      if (postVisit) pending.push({ node, revisit: true })
      const next = queue ? [left, right] : [right, left]
      for (const child of next) if (child !== null) pending.push({ node: child })
    }
    push(node, postVisit
      ? (revisit ? `两棵子树都已处理，回访并输出 ${node}。` : `先记下回访 ${node}，再把它的孩子安排到栈顶。`)
      : `${queue ? '队首出队' : '栈顶弹出'}并输出 ${node}。${queue ? '先左后右入队。' : '先右后左压栈。'}`, 'processed')
  }
  return frames
}

export function reconstruct(first: string[], inorder: string[], order: 'pre' | 'post') {
  if (!first.length || first.length > 40 || first.length !== inorder.length ||
      new Set(first).size !== first.length || new Set(inorder).size !== inorder.length) {
    throw new Error('请输入两条等长、包含 1–40 个不同结点的序列。')
  }
  const frames: Frame[] = []
  const children = Object.create(null) as TreeChildren
  function visit(input: string[], middle: string[]): string | null {
    if (!input.length) return null
    const node = order === 'pre' ? input[0] : input[input.length - 1]
    const cut = middle.indexOf(node)
    if (cut < 0) throw new Error(`${node} 不在对应的中序区段 [${middle.join(' ')}] 中，序列不配套。`)
    const rest = order === 'pre' ? input.slice(1) : input.slice(0, -1)
    frames.push({
      node, phase: 'split',
      action: `取${order === 'pre' ? '先序首项' : '后序末项'} ${node} 为根。中序左边有 ${cut} 个结点，右边有 ${middle.length - cut - 1} 个。`,
      output: [],
      lists: [
        { name: order === 'pre' ? '当前先序' : '当前后序', values: input },
        { name: '当前中序', values: middle },
        { name: '左子树中序', values: middle.slice(0, cut) },
        { name: '右子树中序', values: middle.slice(cut + 1) },
      ],
    })
    children[node] = [visit(rest.slice(0, cut), middle.slice(0, cut)), visit(rest.slice(cut), middle.slice(cut + 1))]
    return node
  }
  return { tree: { root: visit(first, inorder)!, children }, frames }
}
