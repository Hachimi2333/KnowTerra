import * as T from 'three'
import type { Block } from '../lib/api'
import { recursiveFrames, waitingFrames, type Tree } from '../lib/binary-traversal'
import { Parts, tau } from './parts'
export const families = {
  K01: '结构枝晶',
  K02: '概念单晶',
  K03: '过程轨道晶',
  K04: '推导层晶',
  K05: '辨析对晶',
  K06: '迁移门晶',
}
export const states = { unseen: '未探索', active: '探索中', explored: '已探索', complete: '已掌握' }
export type Crystal = {
  id: keyof typeof families
  status: keyof typeof states
  step?: number
  total?: number
}
export function crystalKind(blocks: Block[], transfer = false): Crystal['id'] {
  if (blocks.some((b) => b.type === 'binary-traversal')) return 'K03'
  if (blocks.some((b) => b.type === 'tree-representation')) return 'K01'
  if (blocks.some((b) => b.type === 'formula')) return 'K04'
  if (blocks.some((b) => b.type === 'diagram' && b.layout === 'compare')) return 'K05'
  if (blocks.some((b) => b.type === 'steps')) return 'K03'
  return transfer ? 'K06' : 'K02'
}
export function trace(block: Extract<Block, { type: 'binary-traversal' }>) {
  if (!['orders', 'queue', 'leaves', 'stack'].includes(block.mode)) return []
  const { root, children } = block
  const seen = new Set<string>()
  function check(node: string | null): boolean {
    if (node === null) return true
    if (typeof node !== 'string' || seen.has(node) || seen.size >= 64 || !Object.hasOwn(children, node))
      return false
    const pair = children[node]
    if (!Array.isArray(pair) || pair.length !== 2) return false
    seen.add(node)
    return check(pair[0]) && check(pair[1])
  }
  if (!children || !check(root) || seen.size !== Object.keys(children).length) return []
  const tree: Tree = { root, children }
  const order = block.default_order ?? 'pre'
  const frames =
    block.mode === 'queue' || block.mode === 'stack'
      ? waitingFrames(tree, order, block.mode === 'queue')
      : recursiveFrames(tree, order, block.mode === 'leaves' ? 'leaves' : 'orders', block.labels ?? {})
  return frames.filter((f, i) => f.output.length > (frames[i - 1]?.output.length ?? 0))
}
export function decorateCrystal(group: T.Group, { status, id, step, total }: Crystal) {
  const phase = Object.keys(states).indexOf(status)
  group.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const gem = o.material.name === 'Jewel'
    if (phase >= 2 && !gem) return
    const mat = (o.material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: phase === 0 ? 0.99 : gem ? 0.19 : 0.52,
      metalness: gem ? 0.07 : 0.24,
    }))
    o.userData.localMaterial = true
    if (!phase) {
      mat.vertexColors = false
      mat.color.set(gem ? '#738999' : '#475666')
    } else if (phase === 1) {
      mat.color.set(gem ? '#89cef8' : '#8892ac')
    } else {
      mat.emissive.set(phase === 3 ? '#13795b' : '#143868')
      mat.emissiveIntensity = 0.68
      mat.transparent = true
      mat.opacity = 0.79
    }
  })
  const m = new Parts()
  if (phase > 0) {
    const full = phase === 3,
      teal = full ? '#64ffbe' : '#7bdcff'
    const count = phase === 1 ? 1 : phase === 2 ? 3 : 6
    for (let i = 0; i < count; i++) {
      const a = (i * tau) / 6
      m.rock([Math.sin(a) * 1.07, 0.5, Math.cos(a) * 1.07], [0.09, 0.15, 0.09], teal, a)
    }
    if (full) {
      m.ring([0, 0.24, 0], 1.14, 0.053, teal)
      m.ring([0, 0.48, 0], 1.13, 0.027, '#ffe086')
      for (let j = 0; j < 5; j++) {
        const a = (j - 2) * 0.48
        m.rock(
          [Math.sin(a) * 0.83, 4.12 + Math.cos(a) * 0.47, 0],
          [0.075, j === 2 ? 0.218 : 0.116, 0.07],
          '#ffda71',
        )
      }
    }
    if (phase === 1) m.beam([0, 0.91, 0.42], [0, 1.48, 0.42], 0.098, teal, 0.013, 5)
    else if (id === 'K05') for (const x of [-0.74, 0.74]) m.rock([x, 2.48, 0], [0.213, 0.43, 0.213], teal)
    else m.rock([0, 2.58, 0], [0.21, 0.471, 0.21], teal)
  }
  if (id === 'K03' && step && total) {
    for (let j = 0; j < total; j++) {
      const a = (tau * j) / total
      const r = j === step - 1 ? 0.176 : 0.074
      m.rock([1.7 * Math.sin(a), 2.468 + 1.7 * Math.cos(a), 0.1], [r, r, r], j < step ? '#ffcf58' : '#56748a')
    }
  }
  if (!phase && !step) return
  const signals = m.finish()
  signals.userData.unique = true
  group.add(signals)
}
