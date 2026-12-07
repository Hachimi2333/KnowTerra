import { ArrowRight, CheckCircle2, Compass, Map as MapIcon } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { ExplorationMap, KnowledgeNode, Project, Region } from '@/lib/api'
import { cn } from '@/lib/utils'

function mappedNodes(map: ExplorationMap): string[] {
  return [...map.node_ids, ...map.children.flatMap(mappedNodes)]
}

interface ExplorationAtlasProps {
  root: ExplorationMap
  project: Project
  onOpenNode: (node: KnowledgeNode, region: Region) => void
}

export function ExplorationAtlas({ root, project, onOpenNode }: ExplorationAtlasProps) {
  const [path, setPath] = useState([root])
  const current = path[path.length - 1]
  const entries = new Map(project.regions.flatMap(region =>
    region.nodes.map(node => [node.id, { node, region }] as const)
  ))
  const ids = mappedNodes(current)
  const explored = ids.filter(id => project.progress[id]?.explored).length
  const nextId = ids.find(id => !project.progress[id]?.explored)

  const cards = [
    ...current.node_ids.map(id => {
      const entry = entries.get(id)!
      const progress = project.progress[id]
      return {
        id, title: entry.node.title, summary: entry.node.summary,
        completed: Boolean(progress?.explored), started: Boolean(progress?.explored),
        status: progress?.mastered ? '已掌握' : progress?.explored ? '已探索' : '待探索',
        next: id === nextId, isMap: false,
        open: () => onOpenNode(entry.node, entry.region),
      }
    }),
    ...current.children.map(map => {
      const leaves = mappedNodes(map)
      const visited = leaves.filter(id => project.progress[id]?.explored).length
      return {
        id: map.id, title: map.title, summary: map.route,
        completed: visited === leaves.length, started: visited > 0,
        status: `${visited}/${leaves.length} 已探索`,
        next: Boolean(nextId && leaves.includes(nextId)), isMap: true,
        open: () => setPath(previous => [...previous, map]),
      }
    }),
  ]

  return (
    <div className="h-full flex-1 overflow-y-auto bg-muted/20">
      <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
        <nav aria-label="地图层级" className="flex flex-wrap items-center gap-1">
          {path.map((map, index) => (
            <div key={map.id} className="flex items-center gap-1">
              {index > 0 && <span className="text-muted-foreground" aria-hidden>/</span>}
              <Button variant="ghost" size="sm" aria-current={map === current ? 'page' : undefined}
                className={cn(map === current && 'font-semibold')}
                onClick={() => setPath(path.slice(0, index + 1))}>
                {map.title}
              </Button>
            </div>
          ))}
        </nav>
        <Card>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{current.title}</h2>
              <Badge variant="secondary">探索度 {explored}/{ids.length} · {Math.round(explored / ids.length * 100)}%</Badge>
            </div>
            <Progress aria-label="探索度" value={explored / ids.length * 100} />
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Compass className="mt-0.5 size-4 shrink-0" aria-hidden />
              {current.route}
            </p>
          </CardContent>
        </Card>
        <ol className="grid gap-3 sm:grid-cols-2" aria-label="地图中的探索路线">
          {cards.map(card => (
            <li key={`${card.isMap ? 'map' : 'node'}-${card.id}`}>
              <Card className={cn('h-full border-l-4', card.completed && 'border-l-primary bg-primary/5', !card.completed && card.started && 'border-l-primary/55', !card.started && 'border-l-muted-foreground/30')}>
                <CardContent className="flex h-full flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 font-semibold">
                      {card.isMap && <MapIcon className="size-4 shrink-0" aria-hidden />}
                      {card.title}
                    </h3>
                    <Badge variant={card.started ? 'default' : 'secondary'}>
                      {card.completed && <CheckCircle2 className="size-3" aria-hidden />}
                      {card.status}
                    </Badge>
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{card.summary}</p>
                  <div className="mt-auto flex items-center justify-between gap-2">
                    <Button variant={card.next ? 'default' : 'outline'} size="sm" onClick={card.open}
                      aria-label={`${card.isMap ? '进入子地图' : '学习'}：${card.title}`}>
                      {card.isMap ? '进入子地图' : '打开讲解'}
                      <ArrowRight className="size-4" aria-hidden />
                    </Button>
                    {card.next && <span className="text-xs font-medium text-primary">推荐下一站</span>}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
