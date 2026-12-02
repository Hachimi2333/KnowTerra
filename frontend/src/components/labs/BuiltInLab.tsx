import { GraphTreeLab } from './GraphTreeLab'
import { BufferLab, ListLab, StabilityLab } from './LinearLab'
import { SortLab } from './SortLab'

export const builtInLabs: Record<string, string> = {
  array: '数组地址计算实验',
  list: '沿引用访问链表实验',
  stack: '栈的压入与弹出实验',
  queue: '队列的加入与取出实验',
  'binary-tree': '二叉树三种遍历顺序',
  bst: '二叉搜索树查找路径',
  inorder: '亲手执行树遍历',
  'ordered-keys': '验证中序有序输出',
  graph: '顶点与直接邻接边',
  adjacency: '从图结构读出邻接关系',
  bfs: '广度优先搜索队列演示',
  dfs: '深度优先与广度优先对比',
  insertion: '插入排序分步可视化',
  merge: '归并排序分段合并',
  quick: '快速排序枢轴划分',
  stability: '排序稳定性顺序对比',
}

export function BuiltInLab({ id }: { id: string }) {
  if (id === 'array' || id === 'list') return <ListLab linked={id === 'list'} />
  if (id === 'queue' || id === 'stack') return <BufferLab queue={id === 'queue'} />
  if (['binary-tree', 'bst', 'inorder', 'ordered-keys'].includes(id)) return <GraphTreeLab id={id} kind="tree" />
  if (['graph', 'adjacency', 'dfs', 'bfs'].includes(id)) return <GraphTreeLab id={id} kind="graph" />
  if (id === 'stability') return <StabilityLab />
  if (['insertion', 'merge', 'quick'].includes(id)) return <SortLab id={id} />
  return null
}
