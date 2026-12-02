import { ArrowDown, ArrowUpRight, CheckCircle2, Circle, GitBranch } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { KnowledgeNode, Region, World } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'

export interface LinkedCard {
  node: KnowledgeNode
  region: Region
  regionIndex: number
  label: string
  isSequentialFallback?: boolean
}

interface LineageRailProps {
  direction: 'incoming' | 'outgoing'
  items: LinkedCard[]
  world: World
  onSelect: (node: KnowledgeNode, region: Region) => void
}

/**
 * Clean, zero-crossing SVG fan-in / fan-out connectors linking prerequisite
 * and follow-up Shadcn cards directly to the central DocumentCard stem.
 */
export function LineageRail({ direction, items, world, onSelect }: LineageRailProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  if (!items.length) return null

  const count = items.length
  const isIncoming = direction === 'incoming'
  const centers = items.map((_, i) => ((i + 0.5) / count) * 100)

  return (
    <section
      className="mx-auto w-full max-w-4xl"
      aria-label={isIncoming ? '前置知识脉络' : '后续延伸脉络'}
    >
      {!isIncoming && (
        <BranchSvg direction="outgoing" centers={centers} items={items} hoveredId={hoveredId} />
      )}

      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <GitBranch className="size-3.5" />
          <span>{isIncoming ? '前置知识连接' : '后续延伸连接'}</span>
          <Badge variant="outline" className="text-[10px]">
            {items.length}
          </Badge>
        </div>
        <span className="text-[11px] text-muted-foreground">点击卡片沿知识脉络切换</span>
      </div>

      <div
        className={cn(
          'grid gap-3',
          count === 1
            ? 'mx-auto max-w-sm grid-cols-1'
            : count === 2
              ? 'mx-auto max-w-2xl grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        )}
      >
        {items.map(({ node, region, regionIndex, label, isSequentialFallback }) => {
          const tone = regionTone(regionIndex)
          const progress = world.progress[node.id]
          const isHovered = hoveredId === node.id

          return (
            <Card
              key={node.id}
              role="button"
              tabIndex={0}
              onMouseEnter={() => setHoveredId(node.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelect(node, region)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(node, region)
                }
              }}
              className={cn(
                'cursor-pointer gap-1.5 border-l-4 py-3 shadow-none transition-all hover:shadow-sm',
                tone.border,
                isHovered && 'border-primary ring-1 ring-ring/40'
              )}
            >
              <CardContent className="space-y-1.5 px-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={cn('size-2 shrink-0 rounded-full', tone.dot)} />
                    <span className="truncate text-[11px] text-muted-foreground">{region.title}</span>
                  </div>
                  <Badge
                    variant={isSequentialFallback ? 'outline' : 'secondary'}
                    className="shrink-0 text-[10px]"
                  >
                    {label}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{node.title}</span>
                  <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
                    {progress?.explored ? (
                      <CheckCircle2 className="size-3.5 text-primary" />
                    ) : (
                      <Circle className="size-3" />
                    )}
                    <ArrowUpRight className="size-3.5" />
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {isIncoming && (
        <BranchSvg direction="incoming" centers={centers} items={items} hoveredId={hoveredId} />
      )}
    </section>
  )
}

function BranchSvg({
  direction,
  centers,
  items,
  hoveredId,
}: {
  direction: 'incoming' | 'outgoing'
  centers: number[]
  items: LinkedCard[]
  hoveredId: string | null
}) {
  const isIncoming = direction === 'incoming'
  // Use clean orthogonal-rounded routing in a normalized 100x44 viewBox so lines never cross
  return (
    <div className="relative mx-auto hidden h-11 w-full max-w-2xl sm:block" aria-hidden="true">
      <svg className="size-full overflow-visible" viewBox="0 0 100 44" preserveAspectRatio="none">
        {centers.map((cx, i) => {
          const item = items[i]
          const isHighlighted = hoveredId === item.node.id
          const d = isIncoming
            ? `M ${cx} 2 C ${cx} 22, 50 22, 50 42`
            : `M 50 2 C 50 22, ${cx} 22, ${cx} 42`
          return (
            <path
              key={item.node.id}
              d={d}
              fill="none"
              vectorEffect="non-scaling-stroke"
              className={cn(
                'transition-all duration-150',
                item.isSequentialFallback ? 'stroke-border' : 'stroke-muted-foreground/45',
                isHighlighted && 'stroke-primary'
              )}
              strokeWidth={isHighlighted ? 2.2 : 1.5}
              strokeDasharray={item.isSequentialFallback ? '4 4' : undefined}
            />
          )
        })}
      </svg>
      <div
        className={cn(
          'pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full border bg-background p-0.5 text-muted-foreground',
          isIncoming ? 'bottom-0 translate-y-1/2' : 'top-0 -translate-y-1/2'
        )}
      >
        <ArrowDown className="size-3" />
      </div>
    </div>
  )
}
