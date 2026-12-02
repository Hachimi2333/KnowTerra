import {
  CheckCircle2, ChevronDown, ChevronRight, ChevronsUpDown, Circle,
  CircleHelp, FileText, Map, Network, Plus, Upload,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'
import { regionTone } from '@/lib/region-colors'
import type { KnowledgeNode, Region, World, WorldSummary } from '@/lib/api'

interface AppSidebarProps {
  world: World
  worlds: WorldSummary[]
  activeRegionId: string | null
  activeNodeId: string | null
  onSelectWorld: (id: string) => void
  onSelectNode: (node: KnowledgeNode, region: Region) => void
  onOpenImport: () => void
}

export function AppSidebar({
  world,
  worlds,
  activeRegionId,
  activeNodeId,
  onSelectWorld,
  onSelectNode,
  onOpenImport,
}: AppSidebarProps) {
  const allNodes = world.regions.flatMap(region => region.nodes)
  const exploredCount = allNodes.filter(node => world.progress[node.id]?.explored).length
  const masteredCount = allNodes.filter(node => world.progress[node.id]?.mastered).length
  const quizCount = allNodes.filter(node => node.quiz).length
  const progressPercent = allNodes.length ? (exploredCount / allNodes.length) * 100 : 0

  return (
    <Sidebar collapsible="icon" aria-label="知识库导航">
      <SidebarHeader className="gap-2 border-b px-3 py-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="pointer-events-none hover:bg-transparent">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Network className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold tracking-tight">知洲 KnowTerra</span>
                <span className="truncate text-xs text-muted-foreground">交互式知识文档工作台</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="default"
                  variant="outline"
                  className="justify-between bg-background"
                  tooltip="切换知识世界"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Map className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">{world.title}</span>
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-64" align="start">
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  知识世界 ({worlds.length})
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {worlds.map(item => (
                  <DropdownMenuItem
                    key={item.id}
                    onClick={() => { if (item.id !== world.id) onSelectWorld(item.id) }}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className={cn('truncate', item.id === world.id && 'font-semibold')}>
                      {item.title}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {item.format === 'example' && (
                        <Badge variant="secondary" className="text-[10px]">示例</Badge>
                      )}
                      {item.id === world.id && (
                        <CheckCircle2 className="size-3.5 text-primary" />
                      )}
                    </div>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onOpenImport} className="gap-2">
                  <Plus className="size-4" />
                  <span>导入新课件 (PDF / PPTX)</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>

        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start border-dashed group-data-[collapsible=icon]:hidden"
          onClick={onOpenImport}
        >
          <Upload className="size-3.5" />
          <span>导入课件</span>
        </Button>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>知识目录 · {world.regions.length} 个分区</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {world.regions.map((region, regionIndex) => {
                const tone = regionTone(regionIndex)
                const done = region.nodes.filter(node => world.progress[node.id]?.explored).length
                const isOpen = activeRegionId ? activeRegionId === region.id : regionIndex === 0

                return (
                  <Collapsible
                    key={region.id}
                    defaultOpen={isOpen}
                    open={activeRegionId === region.id ? true : undefined}
                    className="group/collapsible"
                  >
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip={region.title}>
                          <span className={cn('size-2 shrink-0 rounded-full', tone.dot)} />
                          <span className="truncate font-medium">{region.title}</span>
                          <span className="ml-auto flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                            {done}/{region.nodes.length}
                            <ChevronRight className="size-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                          </span>
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {region.nodes.map(node => {
                            const progress = world.progress[node.id]
                            const isSelected = activeNodeId === node.id
                            return (
                              <SidebarMenuSubItem key={node.id}>
                                <SidebarMenuSubButton
                                  asChild
                                  isActive={isSelected}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onSelectNode(node, region)}
                                    className="w-full text-left"
                                  >
                                    {progress?.explored ? (
                                      <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
                                    ) : node.quiz ? (
                                      <CircleHelp className="size-3.5 shrink-0 text-muted-foreground" />
                                    ) : (
                                      <Circle className="size-3 shrink-0 text-muted-foreground/70" />
                                    )}
                                    <span className="truncate">{node.title}</span>
                                  </button>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            )
                          })}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-3 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
          <FileText className="size-3.5 shrink-0" />
          <span className="truncate" title={world.filename}>{world.filename}</span>
        </div>
        <Card className="gap-2 py-3 shadow-none">
          <CardContent className="space-y-2 px-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-muted-foreground">探索进度</span>
              <span className="font-semibold tabular-nums">
                {exploredCount} <span className="text-muted-foreground">/ {allNodes.length}</span>
              </span>
            </div>
            <Progress value={progressPercent} aria-label="探索进度" className="h-1.5" />
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>测验掌握</span>
              <span className="tabular-nums">{masteredCount} / {quizCount}</span>
            </div>
          </CardContent>
        </Card>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
