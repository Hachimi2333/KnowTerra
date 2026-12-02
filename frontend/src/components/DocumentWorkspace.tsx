import { useEffect, useMemo, useRef } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { KnowledgeNode, NodeProgress, Region, World } from '@/lib/api'
import { DocumentCard } from './DocumentCard'
import { LineageRail, type LinkedCard } from './LineageRail'

interface DocumentWorkspaceProps {
  world: World
  region: Region
  node: KnowledgeNode
  onSelectNode: (node: KnowledgeNode, region: Region) => void
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
  onAskTutor?: () => void
}

export function DocumentWorkspace({
  world,
  region,
  node,
  onSelectNode,
  onSource,
  onProgress,
  onAskTutor,
}: DocumentWorkspaceProps) {
  const topAnchorRef = useRef<HTMLDivElement>(null)

  const regionIndex = useMemo(
    () => Math.max(0, world.regions.findIndex(r => r.id === region.id)),
    [world.regions, region.id]
  )

  const nodeLookup = useMemo(() => {
    const map = new Map<string, { node: KnowledgeNode; region: Region; regionIndex: number }>()
    world.regions.forEach((r, rIdx) => {
      r.nodes.forEach(n => map.set(n.id, { node: n, region: r, regionIndex: rIdx }))
    })
    return map
  }, [world.regions])

  const { incoming, outgoing } = useMemo(() => {
    const inc: LinkedCard[] = []
    const out: LinkedCard[] = []

    for (const edge of world.edges) {
      if (edge.target === node.id) {
        const found = nodeLookup.get(edge.source)
        if (found) inc.push({ ...found, label: edge.label })
      } else if (edge.source === node.id) {
        const found = nodeLookup.get(edge.target)
        if (found) out.push({ ...found, label: edge.label })
      }
    }

    const posInRegion = region.nodes.findIndex(n => n.id === node.id)
    if (!inc.length && posInRegion > 0) {
      inc.push({
        node: region.nodes[posInRegion - 1],
        region,
        regionIndex,
        label: '同区上一节',
        isSequentialFallback: true,
      })
    }
    if (!out.length && posInRegion >= 0 && posInRegion < region.nodes.length - 1) {
      out.push({
        node: region.nodes[posInRegion + 1],
        region,
        regionIndex,
        label: '同区下一节',
        isSequentialFallback: true,
      })
    }

    return { incoming: inc, outgoing: out }
  }, [world.edges, node.id, nodeLookup, region, regionIndex])

  useEffect(() => {
    topAnchorRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }, [world.id, node.id])

  return (
    <ScrollArea className="h-full min-h-0 flex-1 bg-muted/20">
      <div ref={topAnchorRef} className="space-y-2 px-4 py-6 sm:px-8 sm:py-8">
        <LineageRail
          direction="incoming"
          items={incoming}
          world={world}
          onSelect={onSelectNode}
        />

        <DocumentCard
          key={`${world.id}:${node.id}`}
          world={world}
          region={region}
          regionIndex={regionIndex}
          node={node}
          onSource={onSource}
          onProgress={onProgress}
          onAskTutor={onAskTutor}
        />

        <LineageRail
          direction="outgoing"
          items={outgoing}
          world={world}
          onSelect={onSelectNode}
        />
      </div>
    </ScrollArea>
  )
}
