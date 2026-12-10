import {
  ArrowRightLeft, BookOpen, CheckCircle2, ChevronRight, Circle, CircleHelp,
  FilePlus2, FileText, Folder, FolderPlus, Layers3, Map as MapIcon, MoreHorizontal,
  Pencil, Plus, Trash2,
} from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
} from '@/components/ui/sidebar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { KnowledgeNode, MaterialSummary, Project, ProjectSummary, Region } from '@/lib/api'
import {
  locateProject, type CourseGroup, type CourseItem, type CourseTaxonomy,
} from '@/lib/course-taxonomy'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'

type TaxonomyModal =
  | { kind: 'add-group' }
  | { kind: 'rename-group'; group: CourseGroup }
  | { kind: 'add-course'; group: CourseGroup }
  | { kind: 'rename-course'; course: CourseItem }
  | { kind: 'move-course'; course: CourseItem; fromGroupId: string }
  | { kind: 'move-project'; item: ProjectSummary; currentCourseId: string }
  | null

interface AppSidebarProps {
  project: Project
  projects: ProjectSummary[]
  taxonomy: CourseTaxonomy
  activeRegionId: string | null
  activeNodeId: string | null
  onSelectProject: (id: string) => void
  onDeleteProject: (id: string) => void
  onSelectNode: (node: KnowledgeNode, region: Region) => void
  onSelectMaterial: (material: MaterialSummary) => void
  onOpenCreateProject: (courseId?: string) => void
  onAddGroup: (name: string) => void
  onRenameGroup: (groupId: string, name: string) => void
  onDeleteGroup: (groupId: string) => void
  onAddCourse: (groupId: string, name: string) => void
  onRenameCourse: (courseId: string, name: string) => void
  onMoveCourse: (courseId: string, targetGroupId: string) => void
  onDeleteCourse: (courseId: string) => void
  onAssignProject: (projectId: string, courseId: string) => void
}

export function AppSidebar({
  project,
  projects,
  taxonomy,
  activeRegionId,
  activeNodeId,
  onSelectProject,
  onDeleteProject,
  onSelectNode,
  onSelectMaterial,
  onOpenCreateProject,
  onAddGroup,
  onRenameGroup,
  onDeleteGroup,
  onAddCourse,
  onRenameCourse,
  onMoveCourse,
  onDeleteCourse,
  onAssignProject,
}: AppSidebarProps) {
  const [modal, setModal] = useState<TaxonomyModal>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [targetId, setTargetId] = useState('')

  const location = useMemo(() => locateProject(taxonomy, project.id), [taxonomy, project.id])

  const projectsByCourse = useMemo(() => {
    const map = new Map<string, ProjectSummary[]>()
    for (const group of taxonomy.groups) {
      for (const course of group.courses) {
        map.set(course.id, [])
      }
    }
    const fallbackId = taxonomy.groups[0]?.courses[0]?.id
    for (const item of projects) {
      const courseId = taxonomy.assignments[item.id] ?? fallbackId
      if (!courseId) continue
      const bucket = map.get(courseId)
      if (bucket) bucket.push(item)
      else if (fallbackId) map.get(fallbackId)?.push(item)
    }
    return map
  }, [projects, taxonomy])

  const totalCourseCount = useMemo(
    () => taxonomy.groups.reduce((sum, group) => sum + group.courses.length, 0),
    [taxonomy.groups],
  )

  function openModal(next: TaxonomyModal) {
    setModal(next)
    if (!next) return
    if (next.kind === 'add-group' || next.kind === 'add-course') {
      setNameDraft('')
    } else if (next.kind === 'rename-group') {
      setNameDraft(next.group.name)
    } else if (next.kind === 'rename-course') {
      setNameDraft(next.course.name)
    } else if (next.kind === 'move-course') {
      const alternate = taxonomy.groups.find(group => group.id !== next.fromGroupId)?.id ?? next.fromGroupId
      setTargetId(alternate)
    } else if (next.kind === 'move-project') {
      setTargetId(next.currentCourseId)
    }
  }

  function submitModal(event: FormEvent) {
    event.preventDefault()
    if (!modal) return
    if (modal.kind === 'add-group') {
      if (!nameDraft.trim()) return
      onAddGroup(nameDraft)
    } else if (modal.kind === 'rename-group') {
      if (!nameDraft.trim()) return
      onRenameGroup(modal.group.id, nameDraft)
    } else if (modal.kind === 'add-course') {
      if (!nameDraft.trim()) return
      onAddCourse(modal.group.id, nameDraft)
    } else if (modal.kind === 'rename-course') {
      if (!nameDraft.trim()) return
      onRenameCourse(modal.course.id, nameDraft)
    } else if (modal.kind === 'move-course') {
      if (targetId && targetId !== modal.fromGroupId) {
        onMoveCourse(modal.course.id, targetId)
      }
    } else if (modal.kind === 'move-project') {
      if (targetId && targetId !== modal.currentCourseId) {
        onAssignProject(modal.item.id, targetId)
      }
    }
    setModal(null)
  }

  return (
    <>
      <Sidebar collapsible="none" className="w-full min-w-0 bg-transparent" aria-label="课件导航">
        <SidebarHeader className="gap-2 border-b px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 rounded-md border bg-background/80 px-2.5 py-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              {location && (
                <div className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                  <span className="truncate">{location.group.name}</span>
                  <span>/</span>
                  <span className="truncate">{location.course.name}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <MapIcon className="size-3.5 shrink-0 text-primary" />
                <span className="truncate text-xs font-semibold text-foreground">{project.title}</span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="size-7 shrink-0"
              aria-label="新建课件"
              title="新建课件"
              onClick={() => onOpenCreateProject(location?.course.id)}
            >
              <FilePlus2 className="size-3.5" />
            </Button>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <Tabs defaultValue="library" className="flex min-h-0 flex-1 flex-col gap-0">
            <div className="border-b px-3 py-2">
              <TabsList className="grid h-8 w-full grid-cols-3">
                <TabsTrigger value="library" className="gap-1 text-xs">
                  <span>课件</span>
                  <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                    {projects.length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="outline" className="text-xs">
                  目录
                </TabsTrigger>
                <TabsTrigger value="materials" className="gap-1 text-xs">
                  <span>资料</span>
                  <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                    {project.materials.length}
                  </Badge>
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Level 1: 组 -> Level 2: 课程 -> Level 3: 课件 */}
            <TabsContent value="library" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex items-center gap-1.5 border-b px-3 py-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 flex-1 gap-1 text-xs"
                  onClick={() => openModal({ kind: 'add-group' })}
                >
                  <FolderPlus className="size-3.5" />
                  新建组
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 flex-1 gap-1 text-xs"
                  onClick={() => onOpenCreateProject(location?.course.id)}
                >
                  <FilePlus2 className="size-3.5" />
                  新建课件
                </Button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <SidebarGroup>
                  <SidebarGroupContent>
                    <SidebarMenu className="gap-1">
                      {taxonomy.groups.map(group => {
                        const groupCoursewareCount = group.courses.reduce(
                          (sum, course) => sum + (projectsByCourse.get(course.id)?.length ?? 0),
                          0,
                        )
                        return (
                          <Collapsible key={group.id} defaultOpen className="group/group">
                            <SidebarMenuItem>
                              <div className="flex items-center gap-0.5">
                                <CollapsibleTrigger asChild>
                                  <SidebarMenuButton tooltip={group.name} className="flex-1 pr-1">
                                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/group:rotate-90" />
                                    <Folder className="size-3.5 shrink-0 text-primary/80" />
                                    <span className="truncate font-semibold">{group.name}</span>
                                    <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
                                      {groupCoursewareCount}
                                    </span>
                                  </SidebarMenuButton>
                                </CollapsibleTrigger>

                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                      aria-label={`${group.name} 分组操作`}
                                      className="size-6 shrink-0 text-muted-foreground hover:text-foreground"
                                    >
                                      <MoreHorizontal className="size-3.5" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-40">
                                    <DropdownMenuItem onClick={() => openModal({ kind: 'add-course', group })}>
                                      <Plus className="size-3.5" />
                                      新建课程
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => openModal({ kind: 'rename-group', group })}>
                                      <Pencil className="size-3.5" />
                                      重命名组
                                    </DropdownMenuItem>
                                    {taxonomy.groups.length > 1 && (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          variant="destructive"
                                          onClick={() => onDeleteGroup(group.id)}
                                        >
                                          <Trash2 className="size-3.5" />
                                          删除组
                                        </DropdownMenuItem>
                                      </>
                                    )}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>

                              <CollapsibleContent>
                                <SidebarMenuSub className="mr-0 pr-0">
                                  {group.courses.map(course => {
                                    const courseItems = projectsByCourse.get(course.id) ?? []
                                    return (
                                      <SidebarMenuSubItem key={course.id}>
                                        <Collapsible defaultOpen className="group/course">
                                          <div className="flex items-center gap-0.5">
                                            <CollapsibleTrigger asChild>
                                              <SidebarMenuSubButton asChild className="flex-1 cursor-pointer pr-1">
                                                <button type="button" className="w-full text-left">
                                                  <ChevronRight className="size-3 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/course:rotate-90" />
                                                  <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
                                                  <span className="truncate font-medium">{course.name}</span>
                                                  <span className="ml-auto text-[10px] tabular-nums text-muted-foreground">
                                                    {courseItems.length}
                                                  </span>
                                                </button>
                                              </SidebarMenuSubButton>
                                            </CollapsibleTrigger>

                                            <DropdownMenu>
                                              <DropdownMenuTrigger asChild>
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="icon-xs"
                                                  aria-label={`${course.name} 课程操作`}
                                                  className="size-6 shrink-0 text-muted-foreground hover:text-foreground"
                                                >
                                                  <MoreHorizontal className="size-3" />
                                                </Button>
                                              </DropdownMenuTrigger>
                                              <DropdownMenuContent align="end" className="w-40">
                                                <DropdownMenuItem onClick={() => onOpenCreateProject(course.id)}>
                                                  <FilePlus2 className="size-3.5" />
                                                  新建课件
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => openModal({ kind: 'rename-course', course })}>
                                                  <Pencil className="size-3.5" />
                                                  重命名课程
                                                </DropdownMenuItem>
                                                {taxonomy.groups.length > 1 && (
                                                  <DropdownMenuItem
                                                    onClick={() => openModal({ kind: 'move-course', course, fromGroupId: group.id })}
                                                  >
                                                    <ArrowRightLeft className="size-3.5" />
                                                    移动到组
                                                  </DropdownMenuItem>
                                                )}
                                                {totalCourseCount > 1 && (
                                                  <>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem
                                                      variant="destructive"
                                                      onClick={() => onDeleteCourse(course.id)}
                                                    >
                                                      <Trash2 className="size-3.5" />
                                                      删除课程
                                                    </DropdownMenuItem>
                                                  </>
                                                )}
                                              </DropdownMenuContent>
                                            </DropdownMenu>
                                          </div>

                                          <CollapsibleContent>
                                            <div className="mt-0.5 ml-3 flex flex-col gap-0.5 border-l border-sidebar-border pl-2">
                                              {courseItems.map(item => {
                                                const isActive = item.id === project.id
                                                return (
                                                  <div key={item.id} className="group/item flex items-center gap-0.5">
                                                    <button
                                                      type="button"
                                                      onClick={() => { if (!isActive) onSelectProject(item.id) }}
                                                      className={cn(
                                                        'flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                                                        isActive
                                                          ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
                                                          : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                                                      )}
                                                    >
                                                      <Layers3
                                                        className={cn(
                                                          'size-3.5 shrink-0',
                                                          isActive ? 'text-primary' : 'text-muted-foreground',
                                                        )}
                                                      />
                                                      <span className="min-w-0 flex-1 truncate">{item.title}</span>
                                                      {item.format === 'example' && (
                                                        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9.5px] font-normal">
                                                          示例
                                                        </Badge>
                                                      )}
                                                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                                                        {item.explored_count}/{item.node_count}
                                                      </span>
                                                    </button>

                                                    <DropdownMenu>
                                                      <DropdownMenuTrigger asChild>
                                                        <Button
                                                          type="button"
                                                          variant="ghost"
                                                          size="icon-xs"
                                                          aria-label={`${item.title} 课件操作`}
                                                          className="size-6 shrink-0 text-muted-foreground hover:text-foreground"
                                                        >
                                                          <MoreHorizontal className="size-3" />
                                                        </Button>
                                                      </DropdownMenuTrigger>
                                                      <DropdownMenuContent align="end" className="w-40">
                                                        <DropdownMenuItem
                                                          onClick={() => openModal({
                                                            kind: 'move-project',
                                                            item,
                                                            currentCourseId: course.id,
                                                          })}
                                                        >
                                                          <ArrowRightLeft className="size-3.5" />
                                                          移动到课程
                                                        </DropdownMenuItem>
                                                        {item.format !== 'example' && (
                                                          <>
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem
                                                              variant="destructive"
                                                              onClick={() => onDeleteProject(item.id)}
                                                            >
                                                              <Trash2 className="size-3.5" />
                                                              删除课件
                                                            </DropdownMenuItem>
                                                          </>
                                                        )}
                                                      </DropdownMenuContent>
                                                    </DropdownMenu>
                                                  </div>
                                                )
                                              })}

                                              {courseItems.length === 0 && (
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="sm"
                                                  className="h-7 justify-start gap-1.5 px-2 text-[11px] text-muted-foreground"
                                                  onClick={() => onOpenCreateProject(course.id)}
                                                >
                                                  <Plus className="size-3" />
                                                  添加课件
                                                </Button>
                                              )}
                                            </div>
                                          </CollapsibleContent>
                                        </Collapsible>
                                      </SidebarMenuSubItem>
                                    )
                                  })}

                                  {group.courses.length === 0 && (
                                    <SidebarMenuSubItem>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 w-full justify-start gap-1.5 px-2 text-[11px] text-muted-foreground"
                                        onClick={() => openModal({ kind: 'add-course', group })}
                                      >
                                        <Plus className="size-3" />
                                        新建课程
                                      </Button>
                                    </SidebarMenuSubItem>
                                  )}
                                </SidebarMenuSub>
                              </CollapsibleContent>
                            </SidebarMenuItem>
                          </Collapsible>
                        )
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              </div>
            </TabsContent>

            <TabsContent value="outline" className="mt-0 min-h-0 flex-1 overflow-y-auto">
              <SidebarGroup>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {project.regions.map((region, regionIndex) => {
                      const tone = regionTone(regionIndex)
                      const done = region.nodes.filter(node => project.progress[node.id]?.explored).length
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
                                <Badge className={cn('size-2 shrink-0 rounded-full p-0', tone.dot)} />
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
                                  const progress = project.progress[node.id]
                                  const isSelected = activeNodeId === node.id
                                  return (
                                    <SidebarMenuSubItem key={node.id}>
                                      <SidebarMenuSubButton asChild isActive={isSelected}>
                                        <button
                                          type="button"
                                          onClick={() => onSelectNode(node, region)}
                                          className="w-full text-left"
                                        >
                                          {progress?.explored ? (
                                            <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
                                          ) : (node.lesson ? node.lesson.practice_count > 0 : node.quiz !== null) ? (
                                            <CircleHelp className="size-3.5 shrink-0 text-muted-foreground" />
                                          ) : (
                                            <Circle className="size-3.5 shrink-0 text-muted-foreground/70" />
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
            </TabsContent>

            <TabsContent value="materials" className="mt-0 min-h-0 flex-1 overflow-y-auto">
              {project.source_coverage && (
                <div className="space-y-1 border-b px-4 py-2 text-xs text-muted-foreground">
                  <p>地图出处 {project.source_coverage.total - project.source_coverage.unmapped.length}/{project.source_coverage.total} 页</p>
                  {project.source_coverage.unmapped.length > 0 && (
                    <Collapsible>
                      <CollapsibleTrigger asChild>
                        <Button variant="ghost" size="sm">查看未关联的原页</Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent asChild>
                        <ul className="mt-1 list-inside list-disc">
                          {project.source_coverage.unmapped.map(ref => (
                            <li key={`${ref.material_id}:${ref.page}`}>
                              {project.materials.find(material => material.id === ref.material_id)?.filename ?? '课件'} · 第 {ref.page} 页
                            </li>
                          ))}
                        </ul>
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                </div>
              )}
              <SidebarGroup>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {project.materials.map(material => (
                      <SidebarMenuItem key={material.id}>
                        <SidebarMenuButton
                          onClick={() => onSelectMaterial(material)}
                          tooltip={material.filename}
                          className="h-auto py-2"
                        >
                          <FileText className="size-4 shrink-0 text-muted-foreground" />
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="truncate text-xs font-medium">{material.filename}</span>
                            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                              <span>{material.format === 'example' ? '示例' : material.format.toUpperCase()}</span>
                              <span>·</span>
                              <span>{material.page_count} 页</span>
                            </div>
                          </div>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </TabsContent>
          </Tabs>
        </SidebarContent>
      </Sidebar>

      <Dialog open={modal !== null} onOpenChange={open => { if (!open) setModal(null) }}>
        {modal && (
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {modal.kind === 'add-group' && '新建组'}
                {modal.kind === 'rename-group' && '重命名组'}
                {modal.kind === 'add-course' && `新建课程 · ${modal.group.name}`}
                {modal.kind === 'rename-course' && '重命名课程'}
                {modal.kind === 'move-course' && `移动课程 · ${modal.course.name}`}
                {modal.kind === 'move-project' && `移动课件 · ${modal.item.title}`}
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={submitModal} className="space-y-4">
              {(modal.kind === 'add-group' ||
                modal.kind === 'rename-group' ||
                modal.kind === 'add-course' ||
                modal.kind === 'rename-course') && (
                <div className="space-y-1.5">
                  <Label htmlFor="taxonomy-name" className="text-xs">
                    {modal.kind === 'add-group' || modal.kind === 'rename-group' ? '组名称' : '课程名称'}
                  </Label>
                  <Input
                    id="taxonomy-name"
                    autoFocus
                    maxLength={40}
                    value={nameDraft}
                    onChange={event => setNameDraft(event.target.value)}
                    placeholder={
                      modal.kind === 'add-group' || modal.kind === 'rename-group'
                        ? '例如：计算机基础'
                        : '例如：操作系统'
                    }
                  />
                </div>
              )}

              {modal.kind === 'move-course' && (
                <div className="space-y-1.5">
                  <Label htmlFor="move-course-target" className="text-xs">目标组</Label>
                  <Select value={targetId} onValueChange={setTargetId}>
                    <SelectTrigger id="move-course-target" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      {taxonomy.groups.map(group => (
                        <SelectItem key={group.id} value={group.id}>
                          {group.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {modal.kind === 'move-project' && (
                <div className="space-y-1.5">
                  <Label htmlFor="move-project-target" className="text-xs">目标课程</Label>
                  <Select value={targetId} onValueChange={setTargetId}>
                    <SelectTrigger id="move-project-target" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      {taxonomy.groups.map(group => (
                        <SelectGroup key={group.id}>
                          <SelectLabel>{group.name}</SelectLabel>
                          {group.courses.map(course => (
                            <SelectItem key={course.id} value={course.id}>
                              {group.name} / {course.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setModal(null)}>
                  取消
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    (modal.kind === 'add-group' ||
                      modal.kind === 'rename-group' ||
                      modal.kind === 'add-course' ||
                      modal.kind === 'rename-course')
                      ? !nameDraft.trim()
                      : !targetId
                  }
                >
                  确定
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
