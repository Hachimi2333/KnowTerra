import { ArrowRight, CheckCircle2, CircleHelp, Search } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { KnowledgeNode, Region, World } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'

interface DirectoryViewProps {
  world: World
  activeNodeId: string | null
  onSelectNode: (node: KnowledgeNode, region: Region) => void
}

export function DirectoryView({ world, activeNodeId, onSelectNode }: DirectoryViewProps) {
  const [query, setQuery] = useState('')
  const [regionFilter, setRegionFilter] = useState('all')
  const filter = query.trim().toLowerCase()

  const results = world.regions.flatMap((region, regionIndex) => {
    if (regionFilter !== 'all' && region.id !== regionFilter) return []
    return region.nodes
      .filter(node =>
        !filter ||
        [node.title, node.summary, region.title].some(v => v.toLowerCase().includes(filter))
      )
      .map(node => ({ region, regionIndex, node }))
  })

  return (
    <ScrollArea className="h-full min-h-0 flex-1 bg-muted/20">
      <div className="mx-auto max-w-6xl space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] max-w-sm flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="搜索知识卡片"
                placeholder="搜索标题、摘要或分区…"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="bg-background pl-9"
              />
            </div>

            <Select value={regionFilter} onValueChange={setRegionFilter}>
              <SelectTrigger className="w-[180px] bg-background" aria-label="按分区筛选">
                <SelectValue placeholder="全部分区" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部分区</SelectItem>
                {world.regions.map(region => (
                  <SelectItem key={region.id} value={region.id}>{region.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Badge variant="outline" aria-live="polite">
            {results.length} 张卡片
          </Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map(({ region, regionIndex, node }) => {
            const tone = regionTone(regionIndex)
            const progress = world.progress[node.id]
            const isActive = node.id === activeNodeId
            return (
              <Card
                key={node.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectNode(node, region)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectNode(node, region)
                  }
                }}
                className={cn(
                  'cursor-pointer justify-between gap-3 border-l-4 py-4 shadow-none transition-all hover:shadow-sm',
                  tone.border,
                  isActive && 'border-primary ring-1 ring-ring/40'
                )}
              >
                <CardHeader className="space-y-2 px-4 pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary" className={cn('text-[11px]', tone.badge)}>
                      {region.title}
                    </Badge>
                    {progress?.explored ? (
                      <CheckCircle2 className="size-4 text-primary" aria-label={progress.mastered ? '已掌握' : '已探索'} />
                    ) : node.quiz ? (
                      <CircleHelp className="size-4 text-muted-foreground" aria-label="含随堂测验" />
                    ) : null}
                  </div>
                  <CardTitle className="text-base leading-snug">{node.title}</CardTitle>
                </CardHeader>

                <CardContent className="px-4">
                  <CardDescription className="line-clamp-3 text-sm leading-relaxed">
                    {node.summary}
                  </CardDescription>
                </CardContent>

                <CardFooter className="flex items-center justify-between px-4 pt-1 text-xs text-muted-foreground">
                  <span>{node.blocks.length} 个知识块</span>
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    阅读文档 <ArrowRight className="size-3" />
                  </span>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      </div>
    </ScrollArea>
  )
}
