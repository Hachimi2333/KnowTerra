import {
  AlertCircle, LoaderCircle, MessageSquare, Moon,
  PanelRightClose, Settings2, Sun,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useIsMobile } from '@/hooks/use-mobile'
import {
  api, errorText, type Citation, type KnowledgeNode, type MaterialDetail,
  type MaterialSummary, type NodeProgress, type Project, type ProjectSummary,
  type Region, type ServiceStatus,
} from '@/lib/api'
import { AppSidebar } from './components/AppSidebar'
import { DocumentFloatingViewer } from './components/DocumentFloatingViewer'
import {
  CreateProjectDialog, MaterialDialog, SettingsDialog, SourceDialog,
} from './components/HeaderDialogs'
import { ExplorationAtlas } from './components/ExplorationAtlas'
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
          aria-label={resolvedTheme === 'dark' ? '浅色' : '深色'}
          onClick={toggleTheme}
        >
          {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{resolvedTheme === 'dark' ? '浅色' : '深色'}</TooltipContent>
    </Tooltip>
  )
}

function KnowTerraShell() {
  const isMobile = useIsMobile()
  const [list, setList] = useState<ProjectSummary[]>([])
  const [project, setProject] = useState<Project | null>(null)
  const [service, setService] = useState<ServiceStatus | null>(null)
  const [openNodeId, setOpenNodeId] = useState<string | null>(null)
  const [tutorDraft, setTutorDraft] = useState<{ text: string } | null>(null)
  const [tutorNodeId, setTutorNodeId] = useState<string | null>(null)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [mobileTutorOpen, setMobileTutorOpen] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [page, setPage] = useState<Citation | null>(null)
  const [sourceError, setSourceError] = useState('')
  const [materialDetail, setMaterialDetail] = useState<MaterialDetail | null>(null)
  const [materialError, setMaterialError] = useState('')
  const [error, setError] = useState('')
  const [loadingProject, setLoadingProject] = useState(true)

  const latestProject = useRef(0)
  const sourceRequest = useRef(0)
  const materialRequest = useRef(0)

  function showProject(next: Project) {
    setProject(next)
    setOpenNodeId(null)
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

  function handleCreatedProject(next: Project) {
    latestProject.current++
    setLoadingProject(false)
    setError('')
    setList(current => [summaryOf(next), ...current.filter(item => item.id !== next.id)])
    showProject(next)
    setOverlay(null)
  }

  async function handleDeleteProject(id: string) {
    setError('')
    try {
      await api.deleteProject(id)
      const remaining = list.filter(item => item.id !== id)
      setList(remaining)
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
      return { ...current, progress: { ...current.progress, [nodeId]: update } }
    })
  }, [])

  const openNodeCard = useCallback((next: KnowledgeNode, _area: Region) => {
    setOpenNodeId(next.id)
    if (project && !project.progress[next.id]) {
      const id = project.id
      void api.progress(id, next.id, 'open')
        .then(result => updateProgress(id, next.id, result.progress))
        .catch(() => {})
    }
  }, [project, updateProgress])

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

  const handleAskNode = useCallback((target: KnowledgeNode, draft?: string) => {
    setTutorNodeId(target.id)
    if (draft) setTutorDraft({ text: draft })
    if (isMobile) setMobileTutorOpen(true)
    else setTutorOpen(true)
  }, [isMobile])

  const openEntry = useMemo(() => {
    if (!project || !openNodeId) return null
    for (let regionIndex = 0; regionIndex < project.regions.length; regionIndex++) {
      const region = project.regions[regionIndex]
      const node = region.nodes.find(item => item.id === openNodeId)
      if (node) return { region, regionIndex, node }
    }
    return null
  }, [project, openNodeId])

  if (!project) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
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

  const mainWorkspace = (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {project.exploration_map ? (
        <ExplorationAtlas
          key={project.id}
          root={project.exploration_map}
          feedbackPaused={Boolean(openEntry || overlay || (isMobile && mobileTutorOpen))}
          project={project}
          onOpenNode={openNodeCard}
        />
      ) : (
        <OverviewAtlas project={project} activeNodeId={openNodeId} onOpenNode={openNodeCard} />
      )}
      {openEntry && (
        <DocumentFloatingViewer
          key={openEntry.node.id}
          project={project}
          region={openEntry.region}
          regionIndex={openEntry.regionIndex}
          node={openEntry.node}
          canCloseOnEscape={overlay === null}
          onClose={() => setOpenNodeId(null)}
          onAskNode={handleAskNode}
          modelConfigured={Boolean(service?.model_configured)}
          onLessonCreated={(next, id) => {
            const generated = next.regions.flatMap(region => region.nodes).find(node => node.id === id)
            if (!generated?.lesson) return
            setProject(current => current?.id === next.id ? {
              ...current,
              regions: current.regions.map(region => ({
                ...region, nodes: region.nodes.map(node => node.id === id ? generated : node),
              })),
            } : current)
          }}
          onRelated={id => {
            const region = project.regions.find(item => item.nodes.some(node => node.id === id))
            const next = region?.nodes.find(node => node.id === id)
            if (region && next) openNodeCard(next, region)
          }}
          onSource={(materialId, number) => void openSource(materialId, number)}
          onProgress={updateProgress}
        />
      )}
    </div>
  )

  return (
    <SidebarProvider className="h-dvh overflow-hidden">
      <AppSidebar
        project={project}
        projects={list}
        activeRegionId={openEntry?.region.id ?? null}
        activeNodeId={openNodeId}
        onSelectProject={id => void loadProject(id)}
        onDeleteProject={id => void handleDeleteProject(id)}
        onSelectNode={openNodeCard}
        onSelectMaterial={material => void openMaterial(material)}
        onOpenCreateProject={() => setOverlay('create')}
      />

      <SidebarInset className="min-w-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-1 h-4" />
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="flex-nowrap whitespace-nowrap">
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
                    <BreadcrumbSeparator className="hidden md:inline-flex" />
                    <BreadcrumbItem className="hidden min-w-0 md:inline-flex">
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
                <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5">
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

            <div className="flex items-center gap-1.5">
              <Badge variant={service?.model_configured ? 'secondary' : 'outline'} className="hidden font-normal lg:inline-flex">
                {service?.model_configured ? '已配置模型' : '本地'}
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

              <Separator orientation="vertical" className="mx-0.5 h-4" />

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant={(!isMobile && tutorOpen) || (isMobile && mobileTutorOpen) ? 'secondary' : 'outline'}
                    size="sm"
                    className="gap-1.5"
                    onClick={() => {
                      if (isMobile) setMobileTutorOpen(v => !v)
                      else setTutorOpen(v => !v)
                    }}
                  >
                    {!isMobile && tutorOpen ? (
                      <PanelRightClose className="size-3.5" />
                    ) : (
                      <MessageSquare className="size-3.5" />
                    )}
                    <span className="hidden sm:inline">问答</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>问答</TooltipContent>
              </Tooltip>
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

          {isMobile ? (
            <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {mainWorkspace}
            </main>
          ) : (
            <ResizablePanelGroup
              key={tutorOpen ? 'split' : 'single'}
              orientation="horizontal"
              className="min-h-0 flex-1"
            >
              <ResizablePanel
                defaultSize={tutorOpen ? '70%' : '100%'}
                minSize="45%"
                className="flex min-w-0 flex-col overflow-hidden"
              >
                {mainWorkspace}
              </ResizablePanel>

              {tutorOpen && (
                <>
                  <ResizableHandle withHandle />
                  <ResizablePanel
                    defaultSize="30%"
                    minSize="20%"
                    maxSize="45%"
                    className="min-w-0 overflow-hidden"
                  >
                    <Tutor
                      key={project.id}
                      project={project}
                      selectedNodeId={tutorNodeId}
                      draftRequest={tutorDraft}
                      onSelectNodeId={setTutorNodeId}
                      canChat={Boolean(service?.model_configured)}
                      onConfig={() => setOverlay('settings')}
                      onSource={(materialId, number) => void openSource(materialId, number)}
                      onClose={() => setTutorOpen(false)}
                    />
                  </ResizablePanel>
                </>
              )}
            </ResizablePanelGroup>
          )}
        </div>
      </SidebarInset>

      {isMobile && (
        <Sheet open={mobileTutorOpen} onOpenChange={setMobileTutorOpen}>
          <SheetContent side="right" className="w-[88vw] max-w-md p-0" showCloseButton={false}>
            <SheetTitle className="sr-only">问答</SheetTitle>
            <Tutor
              key={project.id}
              project={project}
              selectedNodeId={tutorNodeId}
              draftRequest={tutorDraft}
              onSelectNodeId={setTutorNodeId}
              canChat={Boolean(service?.model_configured)}
              onConfig={() => setOverlay('settings')}
              onSource={(materialId, number) => void openSource(materialId, number)}
              onClose={() => setMobileTutorOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}

      <Dialog open={overlay !== null} onOpenChange={open => { if (!open) setOverlay(null) }}>
        {overlay === 'create' && (
          <CreateProjectDialog
            configured={Boolean(service?.model_configured)}
            onCreated={handleCreatedProject}
            onConfig={() => setOverlay('settings')}
          />
        )}
        {overlay === 'settings' && <SettingsDialog configured={Boolean(service?.model_configured)} />}
        {overlay === 'source' && <SourceDialog page={page} error={sourceError} />}
        {overlay === 'material' && <MaterialDialog material={materialDetail} error={materialError} />}
      </Dialog>
    </SidebarProvider>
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
