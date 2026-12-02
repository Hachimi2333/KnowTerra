import {
  AlertCircle, BookOpen, LoaderCircle, MessageSquare, Moon,
  Network, PanelRightClose, Settings2, Sun,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useIsMobile } from '@/hooks/use-mobile'
import {
  api, errorText, type Citation, type KnowledgeNode, type NodeProgress,
  type Region, type ServiceStatus, type World, type WorldSummary,
} from '@/lib/api'
import { AppSidebar } from './components/AppSidebar'
import { DocumentCanvas } from './components/DocumentCanvas'
import { SettingsDialog, SourceDialog, UploadDialog } from './components/HeaderDialogs'
import { OverviewAtlas } from './components/OverviewAtlas'
import { ThemeProvider, useTheme } from './components/ThemeProvider'
import { Tutor } from './components/Tutor'

type Overlay = 'import' | 'settings' | 'source' | null
type WorkspaceView = 'document' | 'overview'

function summaryOf(world: World): WorldSummary {
  const { id, title, filename, format, created_at } = world
  return { id, title, filename, format, created_at }
}

function pickInitialNode(world: World): { region: Region; node: KnowledgeNode } | null {
  const savedNodeId = localStorage.getItem(`knowterra-node:${world.id}`)
  if (savedNodeId) {
    for (const region of world.regions) {
      const found = region.nodes.find(n => n.id === savedNodeId)
      if (found) return { region, node: found }
    }
  }
  const preferredRegion = world.regions.find(r => r.nodes.some(n => n.id === 'inorder')) ?? world.regions[0]
  if (!preferredRegion) return null
  const preferredNode = preferredRegion.nodes.find(n => n.id === 'inorder') ?? preferredRegion.nodes[0]
  return preferredNode ? { region: preferredRegion, node: preferredNode } : null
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
  const [list, setList] = useState<WorldSummary[]>([])
  const [world, setWorld] = useState<World | null>(null)
  const [service, setService] = useState<ServiceStatus | null>(null)
  const [region, setRegion] = useState<Region | null>(null)
  const [node, setNode] = useState<KnowledgeNode | null>(null)
  const [view, setView] = useState<WorkspaceView>('document')
  const [focusTick, setFocusTick] = useState(0)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [mobileTutorOpen, setMobileTutorOpen] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [page, setPage] = useState<Citation | null>(null)
  const [sourceError, setSourceError] = useState('')
  const [error, setError] = useState('')
  const [loadingWorld, setLoadingWorld] = useState(true)

  const latestWorld = useRef(0)
  const sourceRequest = useRef(0)

  function showWorld(next: World) {
    const initial = pickInitialNode(next)
    setWorld(next)
    setRegion(initial?.region ?? null)
    setNode(initial?.node ?? null)
    setView('document')
    setFocusTick(t => t + 1)
    localStorage.setItem('knowterra-world', next.id)
  }

  async function loadWorld(id: string) {
    const request = ++latestWorld.current
    setLoadingWorld(true)
    setError('')
    try {
      const next = await api.world(id)
      if (request === latestWorld.current) showWorld(next)
    } catch (cause) {
      if (request === latestWorld.current) setError(errorText(cause))
    } finally {
      if (request === latestWorld.current) setLoadingWorld(false)
    }
  }

  async function boot() {
    setLoadingWorld(true)
    setError('')
    try {
      const [status, worlds] = await Promise.all([api.status(), api.worlds()])
      setService(status)
      setList(worlds)
      const last = localStorage.getItem('knowterra-world')
      const initial = worlds.find(item => item.id === last)?.id ?? status.example_id
      await loadWorld(initial)
    } catch (cause) {
      setError(errorText(cause))
      setLoadingWorld(false)
    }
  }

  useEffect(() => {
    void boot()
  }, [])

  function createWorld(next: World) {
    latestWorld.current++
    setLoadingWorld(false)
    setError('')
    setList(current => [summaryOf(next), ...current.filter(item => item.id !== next.id)])
    showWorld(next)
    setOverlay(null)
  }

  const updateProgress = useCallback((worldId: string, nodeId: string, update: NodeProgress) => {
    setWorld(current => {
      if (!current || current.id !== worldId) return current
      const previous = current.progress[nodeId]
      if (previous && (previous.attempts > update.attempts || (previous.explored && !update.explored))) {
        return current
      }
      return { ...current, progress: { ...current.progress, [nodeId]: update } }
    })
  }, [])

  const selectNodeOnly = useCallback((next: KnowledgeNode, area: Region) => {
    setRegion(area)
    setNode(next)
    if (world) {
      localStorage.setItem(`knowterra-node:${world.id}`, next.id)
      if (!world.progress[next.id]) {
        const id = world.id
        void api.progress(id, next.id, 'open')
          .then(result => updateProgress(id, next.id, result.progress))
          .catch(() => {})
      }
    }
  }, [world, updateProgress])

  const jumpToNode = useCallback((next: KnowledgeNode, area: Region) => {
    selectNodeOnly(next, area)
    setView('document')
    setFocusTick(t => t + 1)
  }, [selectNodeOnly])

  const openSource = useCallback(async (number: number) => {
    if (!world) return
    const request = ++sourceRequest.current
    setPage(null)
    setSourceError('')
    setOverlay('source')
    try {
      const next = await api.source(world.id, number)
      if (request === sourceRequest.current) setPage(next)
    } catch (cause) {
      if (request === sourceRequest.current) setSourceError(errorText(cause))
    }
  }, [world])

  if (!world) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
        {loadingWorld ? (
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

  const activeRegion = region ?? world.regions[0]
  const activeNode = node ?? activeRegion?.nodes[0] ?? null

  return (
    <SidebarProvider className="h-dvh overflow-hidden">
      <AppSidebar
        world={world}
        worlds={list}
        activeRegionId={activeRegion?.id ?? null}
        activeNodeId={activeNode?.id ?? null}
        onSelectWorld={id => void loadWorld(id)}
        onSelectNode={jumpToNode}
        onOpenImport={() => setOverlay('import')}
      />

      <SidebarInset className="min-w-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-1 h-4" />
            <Breadcrumb className="hidden min-w-0 lg:flex">
              <BreadcrumbList className="flex-nowrap whitespace-nowrap">
                <BreadcrumbItem className="hidden min-w-0 xl:inline-flex">
                  <span className="max-w-[110px] truncate text-muted-foreground">{world.title}</span>
                </BreadcrumbItem>
                {activeRegion && (
                  <Fragment>
                    <BreadcrumbSeparator className="hidden xl:inline-flex" />
                    <BreadcrumbItem className="min-w-0">
                      <span className="max-w-[100px] truncate text-muted-foreground">{activeRegion.title}</span>
                    </BreadcrumbItem>
                  </Fragment>
                )}
                {activeNode && view === 'document' && (
                  <Fragment>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem className="min-w-0">
                      <BreadcrumbPage className="max-w-[130px] truncate font-medium">
                        {activeNode.title}
                      </BreadcrumbPage>
                    </BreadcrumbItem>
                  </Fragment>
                )}
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <Tabs value={view} onValueChange={v => setView(v as WorkspaceView)}>
            <TabsList aria-label="视图">
              <TabsTrigger value="document" className="gap-1.5 text-xs sm:text-sm">
                <BookOpen className="size-3.5" />
                <span>看文档</span>
              </TabsTrigger>
              <TabsTrigger value="overview" className="gap-1.5 text-xs sm:text-sm">
                <Network className="size-3.5" />
                <span>总览</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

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
        </header>

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {loadingWorld && (
            <Card className="absolute top-4 left-1/2 z-30 -translate-x-1/2 py-1.5 shadow-sm" role="status">
              <CardContent className="flex items-center gap-2 px-3 text-xs">
                <LoaderCircle className="size-3.5 animate-spin" />
                <span>{world.title}</span>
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
              {view === 'document' ? (
                <DocumentCanvas
                  world={world}
                  activeNodeId={activeNode?.id ?? null}
                  focusTick={focusTick}
                  onSelectNode={selectNodeOnly}
                  onSource={number => void openSource(number)}
                  onProgress={updateProgress}
                />
              ) : (
                <OverviewAtlas
                  world={world}
                  activeNodeId={activeNode?.id ?? null}
                  onOpenNode={jumpToNode}
                />
              )}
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
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {view === 'document' ? (
                    <DocumentCanvas
                      world={world}
                      activeNodeId={activeNode?.id ?? null}
                      focusTick={focusTick}
                      onSelectNode={selectNodeOnly}
                      onSource={number => void openSource(number)}
                      onProgress={updateProgress}
                    />
                  ) : (
                    <OverviewAtlas
                      world={world}
                      activeNodeId={activeNode?.id ?? null}
                      onOpenNode={jumpToNode}
                    />
                  )}
                </div>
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
                      key={world.id}
                      world={world}
                      region={activeRegion ?? null}
                      node={activeNode ?? null}
                      canChat={Boolean(service?.model_configured)}
                      onConfig={() => setOverlay('settings')}
                      onSource={number => void openSource(number)}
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
              key={world.id}
              world={world}
              region={activeRegion ?? null}
              node={activeNode ?? null}
              canChat={Boolean(service?.model_configured)}
              onConfig={() => setOverlay('settings')}
              onSource={number => void openSource(number)}
              onClose={() => setMobileTutorOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}

      <Dialog open={overlay !== null} onOpenChange={open => { if (!open) setOverlay(null) }}>
        {overlay === 'import' && (
          <UploadDialog
            configured={Boolean(service?.model_configured)}
            onCreated={createWorld}
            onConfig={() => setOverlay('settings')}
          />
        )}
        {overlay === 'settings' && <SettingsDialog configured={Boolean(service?.model_configured)} />}
        {overlay === 'source' && <SourceDialog page={page} error={sourceError} />}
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
