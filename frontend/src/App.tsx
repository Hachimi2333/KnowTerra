import {
  AlertCircle, Backpack, LoaderCircle, MessageSquare, Moon, Settings2, Sun,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { SidebarProvider } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  api, errorText, type Citation, type KnowledgeNode, type MaterialDetail,
  type MaterialSummary, type NodeProgress, type Project, type ProjectSummary,
  type Region, type ServiceStatus,
} from '@/lib/api'
import {
  addCourse, addGroup, assignProjectToCourse, deleteCourse, deleteGroup,
  firstCourseId, loadTaxonomy, locateProject, moveCourseToGroup, reconcileTaxonomy,
  renameCourse, renameGroup, saveTaxonomy, type CourseTaxonomy,
} from '@/lib/course-taxonomy'
import { AppSidebar } from './components/AppSidebar'
import {
  CreateProjectDialog, MaterialDialog, SettingsDialog, SourceDialog,
} from './components/HeaderDialogs'
import { OverviewAtlas } from './components/OverviewAtlas'
import { ThemeProvider, useTheme } from './components/ThemeProvider'
import { Tutor } from './components/Tutor'

type Overlay = 'create' | 'settings' | 'source' | 'material' | null

function summaryOf(project: Project): ProjectSummary {
  const allNodes = project.regions.flatMap(region => region.nodes)
  const exploredCount = allNodes.filter(node => project.progress[node.id]?.explored).length
  return {
    id: project.id,
    title: project.title,
    format: project.format,
    created_at: project.created_at,
    material_count: project.materials.length,
    node_count: allNodes.length,
    explored_count: exploredCount,
  }
}

function ThemeToggleButton() {
  const { resolvedTheme, toggleTheme } = useTheme()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}
          onClick={toggleTheme}
        >
          {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{resolvedTheme === 'dark' ? '浅色模式' : '深色模式'}</TooltipContent>
    </Tooltip>
  )
}

function KnowTerraShell() {
  const [list, setList] = useState<ProjectSummary[]>([])
  const [taxonomy, setTaxonomy] = useState<CourseTaxonomy>(() => loadTaxonomy())
  const [createCourseId, setCreateCourseId] = useState<string>('')
  const [project, setProject] = useState<Project | null>(null)
  const [service, setService] = useState<ServiceStatus | null>(null)
  const [openNodeId, setOpenNodeId] = useState<string | null>(null)
  const [atlasFocusRequest, setAtlasFocusRequest] = useState<{ nodeId: string; seq: number } | null>(null)
  const focusSeqRef = useRef(0)
  const [tutorDraft, setTutorDraft] = useState<{ text: string } | null>(null)
  const [tutorNodeId, setTutorNodeId] = useState<string | null>(null)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [tutorMounted, setTutorMounted] = useState(false)
  const [bagOpen, setBagOpen] = useState(false)
  const bagTrigger = useRef<HTMLButtonElement>(null)
  const tutorTrigger = useRef<HTMLButtonElement>(null)
  const tutorPanel = useRef<HTMLDivElement>(null)
  const tutorOpener = useRef<HTMLElement | null>(null)
  const bagOpeningDestination = useRef(false)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [page, setPage] = useState<Citation | null>(null)
  const [sourceError, setSourceError] = useState('')
  const [materialDetail, setMaterialDetail] = useState<MaterialDetail | null>(null)
  const [materialError, setMaterialError] = useState('')
  const [error, setError] = useState('')
  const [loadingProject, setLoadingProject] = useState(true)
  const [prefetch, setPrefetch] = useState<{
    projectId: string
    counts: Awaited<ReturnType<typeof api.lessonPrefetchStatus>>
  } | null>(null)

  const latestProject = useRef(0)
  const sourceRequest = useRef(0)
  const materialRequest = useRef(0)

  const updateTaxonomy = useCallback((updater: (current: CourseTaxonomy) => CourseTaxonomy) => {
    setTaxonomy(current => {
      const next = updater(current)
      saveTaxonomy(next)
      return next
    })
  }, [])

  function showProject(next: Project) {
    setProject(next)
    setOpenNodeId(null)
    setAtlasFocusRequest(null)
    setTutorNodeId(null)
    setTutorDraft(null)
    localStorage.setItem('knowterra-project', next.id)
  }

  async function loadProject(id: string) {
    const request = ++latestProject.current
    setLoadingProject(true)
    setError('')
    try {
      const next = await api.project(id)
      if (request === latestProject.current) showProject(next)
    } catch (cause) {
      if (request === latestProject.current) setError(errorText(cause))
    } finally {
      if (request === latestProject.current) setLoadingProject(false)
    }
  }

  async function boot() {
    setLoadingProject(true)
    setError('')
    try {
      const [status, projects] = await Promise.all([api.status(), api.projects()])
      setService(status)
      setList(projects)
      updateTaxonomy(current => reconcileTaxonomy(current, projects))
      const last = localStorage.getItem('knowterra-project') ?? localStorage.getItem('knowterra-world')
      const initial = projects.find(item => item.id === last)?.id ?? status.example_id
      await loadProject(initial)
    } catch (cause) {
      setError(errorText(cause))
      setLoadingProject(false)
    }
  }

  useEffect(() => {
    void boot()
  }, [])

  function handleCreatedProject(next: Project, targetCourseId: string) {
    latestProject.current++
    setLoadingProject(false)
    setError('')
    const nextList = [summaryOf(next), ...list.filter(item => item.id !== next.id)]
    setList(nextList)
    updateTaxonomy(current => reconcileTaxonomy(assignProjectToCourse(current, next.id, targetCourseId), nextList))
    showProject(next)
    setOverlay(null)
  }

  async function handleDeleteProject(id: string) {
    setError('')
    try {
      await api.deleteProject(id)
      const remaining = list.filter(item => item.id !== id)
      setList(remaining)
      updateTaxonomy(current => reconcileTaxonomy(current, remaining))
      if (project?.id === id) {
        const fallback = remaining[0]?.id ?? service?.example_id
        if (fallback) await loadProject(fallback)
      }
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  const updateProgress = useCallback((projectId: string, nodeId: string, update: NodeProgress) => {
    setProject(current => {
      if (!current || current.id !== projectId) return current
      const previous = current.progress[nodeId]
      if (previous && (previous.attempts > update.attempts || (previous.explored && !update.explored))) {
        return current
      }
      const nextProject = { ...current, progress: { ...current.progress, [nodeId]: update } }
      const nextSummary = summaryOf(nextProject)
      setList(items => items.map(item => (item.id === projectId ? nextSummary : item)))
      return nextProject
    })
  }, [])

  const markNodeOpened = useCallback((next: KnowledgeNode) => {
    if (project && !project.progress[next.id]) {
      const id = project.id
      void api.progress(id, next.id, 'open')
        .then(result => updateProgress(id, next.id, result.progress))
        .catch(() => {})
    }
  }, [project, updateProgress])

  const handleAtlasFocusNode = useCallback((next: KnowledgeNode | null, _area: Region | null) => {
    setOpenNodeId(next?.id ?? null)
    if (next) markNodeOpened(next)
  }, [markNodeOpened])

  const handleSidebarSelectNode = useCallback((next: KnowledgeNode, _area: Region) => {
    setAtlasFocusRequest({ nodeId: next.id, seq: ++focusSeqRef.current })
    markNodeOpened(next)
  }, [markNodeOpened])

  const openSource = useCallback(async (materialId: string, number: number) => {
    if (!project) return
    const request = ++sourceRequest.current
    setPage(null)
    setSourceError('')
    setOverlay('source')
    try {
      const next = await api.materialPage(project.id, materialId, number)
      if (request === sourceRequest.current) setPage(next)
    } catch (cause) {
      if (request === sourceRequest.current) setSourceError(errorText(cause))
    }
  }, [project])

  const openMaterial = useCallback(async (material: MaterialSummary) => {
    if (!project) return
    const request = ++materialRequest.current
    setMaterialDetail(null)
    setMaterialError('')
    setOverlay('material')
    try {
      const detail = await api.material(project.id, material.id)
      if (request === materialRequest.current) setMaterialDetail(detail)
    } catch (cause) {
      if (request === materialRequest.current) setMaterialError(errorText(cause))
    }
  }, [project])

  const changeTutorOpen = useCallback((open: boolean) => {
    if (open) {
      if (!tutorPanel.current?.contains(document.activeElement)) {
        tutorOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      }
      setTutorMounted(true)
    }
    setTutorOpen(open)
    if (!open) {
      requestAnimationFrame(() => {
        const opener = tutorOpener.current
        if (opener?.isConnected) opener.focus({ preventScroll: true })
        else tutorTrigger.current?.focus({ preventScroll: true })
      })
    }
  }, [])

  const handleAskNode = useCallback((target: KnowledgeNode, draft?: string) => {
    setTutorNodeId(target.id)
    if (draft) setTutorDraft({ text: draft })
    changeTutorOpen(true)
    requestAnimationFrame(() => tutorPanel.current?.focus({ preventScroll: true }))
  }, [changeTutorOpen])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || overlay) return
      if (event.key === 'Escape' && tutorOpen && !bagOpen) {
        event.preventDefault()
        changeTutorOpen(false)
      }
      if (event.key.toLowerCase() === 'b' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        bagOpeningDestination.current = false
        setBagOpen(open => !open)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [bagOpen, changeTutorOpen, overlay, tutorOpen])

  useEffect(() => {
    if (tutorOpen) tutorPanel.current?.focus({ preventScroll: true })
  }, [tutorOpen])

  function leaveBag(action: () => void, openingDestination = false) {
    bagOpeningDestination.current = openingDestination
    setBagOpen(false)
    action()
  }

  const prefetchProjectId = project?.format === 'custom' && service?.model_configured ? project.id : null
  useEffect(() => {
    if (!prefetchProjectId) return
    const projectId = prefetchProjectId
    const controller = new AbortController()
    let timer: number
    async function update() {
      try {
        const counts = await api.lessonPrefetchStatus(projectId, controller.signal)
        if (!controller.signal.aborted) setPrefetch({ projectId, counts })
      } catch {
        // Keep polling when the local server is temporarily unavailable.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(() => void update(), 5000)
    }
    void api.prefetchLessons(projectId).catch(() => {}).then(() => {
      if (!controller.signal.aborted) void update()
    })
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [prefetchProjectId])
  const generation = prefetch?.projectId === prefetchProjectId ? prefetch?.counts : undefined

  const mergeLesson = useCallback((next: Project, nodeId: string) => {
    const generated = next.regions.flatMap(region => region.nodes).find(node => node.id === nodeId)
    if (!generated?.lesson) return
    setProject(current => current?.id === next.id ? {
      ...current,
      regions: current.regions.map(region => ({
        ...region, nodes: region.nodes.map(node => node.id === nodeId ? generated : node),
      })),
    } : current)
  }, [])

  const openEntry = useMemo(() => {
    if (!project || !openNodeId) return null
    for (let regionIndex = 0; regionIndex < project.regions.length; regionIndex++) {
      const region = project.regions[regionIndex]
      const node = region.nodes.find(item => item.id === openNodeId)
      if (node) return { region, regionIndex, node }
    }
    return null
  }, [project, openNodeId])

  const projectLocation = useMemo(
    () => locateProject(taxonomy, project?.id),
    [taxonomy, project?.id],
  )

  if (!project) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background p-6 text-foreground">
        {loadingProject ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <LoaderCircle className="size-4 animate-spin" />
            <span>KnowTerra</span>
          </div>
        ) : (
          <div className="max-w-md space-y-4 text-center">
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
            <Button onClick={() => void boot()}>重试</Button>
          </div>
        )}
      </main>
    )
  }

  const allNodes = project.regions.flatMap(item => item.nodes)
  const exploredCount = allNodes.filter(item => project.progress[item.id]?.explored).length
  const quizNodes = allNodes.filter(item => item.lesson ? item.lesson.practice_count > 0 : item.quiz !== null)
  const masteredCount = quizNodes.filter(item => project.progress[item.id]?.mastered).length
  const quizCount = quizNodes.length
  const progressPercent = allNodes.length ? (exploredCount / allNodes.length) * 100 : 0

  return (
    <Sheet open={bagOpen} onOpenChange={open => {
      if (open) bagOpeningDestination.current = false
      setBagOpen(open)
    }}>
      <SheetContent
        side="left"
        className="terra-utility-panel w-[min(90vw,22rem)] max-w-none gap-0 p-0 sm:max-w-none"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={event => {
          if (bagOpeningDestination.current) event.preventDefault()
        }}
      >
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-2.5">
          <SheetTitle className="text-sm font-semibold">行囊</SheetTitle>
          <SheetClose asChild>
            <Button variant="ghost" size="sm" className="h-7 text-xs">收起</Button>
          </SheetClose>
        </div>
        <SidebarProvider keyboardShortcut={false} className="min-h-0 flex-1">
          <AppSidebar
            project={project}
            projects={list}
            taxonomy={taxonomy}
            activeRegionId={openEntry?.region.id ?? null}
            activeNodeId={openNodeId}
            onSelectProject={id => leaveBag(() => void loadProject(id))}
            onDeleteProject={id => void handleDeleteProject(id)}
            onSelectNode={(node, region) => leaveBag(() => handleSidebarSelectNode(node, region), node.id !== openNodeId)}
            onSelectMaterial={material => leaveBag(() => void openMaterial(material), true)}
            onOpenCreateProject={courseId => leaveBag(() => {
              setCreateCourseId(courseId ?? projectLocation?.course.id ?? firstCourseId(taxonomy))
              setOverlay('create')
            }, true)}
            onAddGroup={name => updateTaxonomy(current => addGroup(current, name).taxonomy)}
            onRenameGroup={(groupId, name) => updateTaxonomy(current => renameGroup(current, groupId, name))}
            onDeleteGroup={groupId => updateTaxonomy(current => deleteGroup(current, groupId))}
            onAddCourse={(groupId, name) => updateTaxonomy(current => addCourse(current, groupId, name).taxonomy)}
            onRenameCourse={(courseId, name) => updateTaxonomy(current => renameCourse(current, courseId, name))}
            onMoveCourse={(courseId, targetGroupId) => updateTaxonomy(current => moveCourseToGroup(current, courseId, targetGroupId))}
            onDeleteCourse={courseId => updateTaxonomy(current => deleteCourse(current, courseId))}
            onAssignProject={(projectId, courseId) => updateTaxonomy(current => assignProjectToCourse(current, projectId, courseId))}
          />
        </SidebarProvider>
      </SheetContent>

      <main className="flex h-dvh min-w-0 flex-col overflow-hidden bg-background text-foreground">
        <header className="terra-app-header flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SheetTrigger asChild>
              <Button
                ref={bagTrigger}
                variant="outline"
                size="icon-sm"
                className="terra-bag-trigger -ml-1"
                aria-label="打开行囊"
                title="行囊 (Ctrl+B)"
              >
                <Backpack className="size-4" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <Separator orientation="vertical" className="mr-1 h-4" />
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="flex-nowrap whitespace-nowrap">
                {projectLocation && (
                  <Fragment>
                    <BreadcrumbItem className="hidden min-w-0 lg:inline-flex">
                      <span className="max-w-[100px] truncate text-muted-foreground">
                        {projectLocation.group.name}
                      </span>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator className="hidden lg:inline-flex" />
                    <BreadcrumbItem className="hidden min-w-0 sm:inline-flex">
                      <span className="max-w-[110px] truncate text-muted-foreground">
                        {projectLocation.course.name}
                      </span>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator className="hidden sm:inline-flex" />
                  </Fragment>
                )}
                <BreadcrumbItem className="min-w-0">
                  {openEntry ? (
                    <span className="max-w-[140px] truncate text-muted-foreground">{project.title}</span>
                  ) : (
                    <BreadcrumbPage className="max-w-[180px] truncate font-medium">
                      {project.title}
                    </BreadcrumbPage>
                  )}
                </BreadcrumbItem>
                {openEntry && (
                  <Fragment>
                    <BreadcrumbSeparator className="hidden xl:inline-flex" />
                    <BreadcrumbItem className="hidden min-w-0 xl:inline-flex">
                      <span className="max-w-[110px] truncate text-muted-foreground">{openEntry.region.title}</span>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem className="min-w-0">
                      <BreadcrumbPage className="max-w-[140px] truncate font-medium">
                        {openEntry.node.title}
                      </BreadcrumbPage>
                    </BreadcrumbItem>
                  </Fragment>
                )}
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5">
                  <span className="hidden text-xs text-muted-foreground sm:inline">进度</span>
                  <Progress value={progressPercent} aria-label="学习进度" className="h-1.5 w-16 sm:w-24" />
                  <span className="text-xs font-medium tabular-nums">
                    {exploredCount}/{allNodes.length}
                  </span>
                  {quizCount > 0 && (
                    <Badge variant="secondary" className="hidden h-5 px-1.5 text-[10px] font-normal md:inline-flex">
                      测验 {masteredCount}/{quizCount}
                    </Badge>
                  )}
                </div>
              </TooltipTrigger>
              <TooltipContent>
                已探索 {exploredCount} / {allNodes.length} 个卡片 · 测验通过 {masteredCount} / {quizCount}
              </TooltipContent>
            </Tooltip>

            {generation && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="text-xs text-muted-foreground tabular-nums" role="status">
                    微课 {generation.ready}/{allNodes.length}
                    {generation.running > 0 && <span className="hidden sm:inline"> · {generation.running} 节生成中</span>}
                    {generation.failed > 0 && <span className="hidden sm:inline"> · {generation.failed} 节失败</span>}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {generation.ready} 节就绪 · {generation.running} 节生成中 · {generation.idle + generation.queued} 节等待 · {generation.failed} 节失败
                </TooltipContent>
              </Tooltip>
            )}

            <div className="flex items-center gap-1">
              <Badge
                variant={service?.model_configured ? 'secondary' : 'outline'}
                title={service?.model_name || undefined}
                className="hidden max-w-[160px] truncate font-normal lg:inline-flex"
              >
                {service?.model_configured ? (service.model_name || '已配置模型') : '本地'}
              </Badge>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="模型配置" onClick={() => setOverlay('settings')}>
                    <Settings2 className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>模型配置</TooltipContent>
              </Tooltip>

              <ThemeToggleButton />
            </div>
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {loadingProject && (
            <Card className="absolute top-4 left-1/2 z-30 -translate-x-1/2 py-1.5 shadow-sm" role="status">
              <CardContent className="flex items-center gap-2 px-3 text-xs">
                <LoaderCircle className="size-3.5 animate-spin" />
                <span>{project.title}</span>
              </CardContent>
            </Card>
          )}

          {error && (
            <div className="absolute top-4 left-1/2 z-30 w-full max-w-md -translate-x-1/2 px-4">
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </div>
          )}

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <OverviewAtlas
              project={project}
              activeNodeId={openNodeId}
              focusRequest={atlasFocusRequest}
              modelConfigured={Boolean(service?.model_configured)}
              onFocusNode={handleAtlasFocusNode}
              onAskNode={handleAskNode}
              onSource={(materialId, number) => void openSource(materialId, number)}
              onProgress={updateProgress}
              onLessonCreated={mergeLesson}
            />
          </div>

          <Collapsible className="contents" open={tutorOpen} onOpenChange={changeTutorOpen}>
            <div className="terra-tutor-anchor">
              <CollapsibleTrigger asChild>
                <Button
                  ref={tutorTrigger}
                  size="icon"
                  className="terra-tutor-trigger"
                  title="AI 助教"
                  aria-label={tutorOpen ? '收起 AI 助教' : '打开 AI 助教'}
                >
                  <MessageSquare className="size-4" aria-hidden="true" />
                </Button>
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent
              forceMount
              ref={tutorPanel}
              tabIndex={-1}
              className="terra-utility-panel terra-tutor-panel data-[state=closed]:hidden"
            >
              {tutorMounted && (
                <Tutor
                  key={project.id}
                  project={project}
                  selectedNodeId={tutorNodeId}
                  draftRequest={tutorDraft}
                  onSelectNodeId={setTutorNodeId}
                  canChat={Boolean(service?.model_configured)}
                  onConfig={() => setOverlay('settings')}
                  onSource={(materialId, number) => void openSource(materialId, number)}
                  onClose={() => changeTutorOpen(false)}
                />
              )}
            </CollapsibleContent>
          </Collapsible>
        </div>
      </main>

      <Dialog open={overlay !== null} onOpenChange={open => { if (!open) setOverlay(null) }}>
        {overlay === 'create' && (
          <CreateProjectDialog
            configured={Boolean(service?.model_configured)}
            activeModel={service?.model_name}
            availableModels={service?.available_models}
            taxonomy={taxonomy}
            defaultCourseId={createCourseId || projectLocation?.course.id || firstCourseId(taxonomy)}
            onCreated={handleCreatedProject}
            onConfig={() => setOverlay('settings')}
          />
        )}
        {overlay === 'settings' && (
          <SettingsDialog
            configured={Boolean(service?.model_configured)}
            activeModel={service?.model_name}
            availableModels={service?.available_models}
            onModelUpdated={setService}
          />
        )}
        {overlay === 'source' && <SourceDialog page={page} error={sourceError} />}
        {overlay === 'material' && <MaterialDialog material={materialDetail} error={materialError} />}
      </Dialog>
    </Sheet>
  )
}

export function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <KnowTerraShell />
      </TooltipProvider>
    </ThemeProvider>
  )
}
