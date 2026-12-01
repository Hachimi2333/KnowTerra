import {
  BookOpen, Check, ChevronDown, Circle, FileText, FolderOpen, Layers3,
  LayoutGrid, LoaderCircle, Map, Maximize2, Minimize2, Network, Search, Settings2, Sparkles, Upload, X,
} from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  api, errorText, sourceLabel, type Citation, type KnowledgeNode, type NodeProgress,
  type Region, type ServiceStatus, type World, type WorldSummary,
} from '@/lib/api'
import { Atlas } from './components/Atlas'
import { Learning } from './components/Learning'
import { Tutor } from './components/Tutor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type Overlay = 'import' | 'settings' | 'source' | null

function summaryOf(world: World): WorldSummary {
  const { id, title, filename, format, created_at } = world
  return { id, title, filename, format, created_at }
}

function UploadDialog({ configured, onCreated, onConfig }: { configured: boolean; onCreated: (world: World) => void; onConfig: () => void }) {
  const [selected, setSelected] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [isDropping, setIsDropping] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)

  function select(file: File | undefined) {
    if (!file || inFlight.current) return
    setError('')
    setSelected(null)
    if (!/\.(pdf|pptx)$/i.test(file.name)) return setError('请选择 PDF 或 PPTX 课件。')
    if (file.size > 12 * 1024 * 1024) return setError('课件超过 12 MB，请选择较小的文件。')
    if (!file.size) return setError('课件文件为空。')
    setSelected(file)
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setIsDropping(false)
    select(event.dataTransfer.files[0])
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!selected || inFlight.current || !configured) return
    inFlight.current = true
    setPending(true)
    setError('')
    try {
      onCreated(await api.upload(selected))
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <DialogContent onInteractOutside={event => { if (pending) event.preventDefault() }} onEscapeKeyDown={event => { if (pending) event.preventDefault() }}
      showCloseButton={!pending}>
      <DialogTitle>导入课件</DialogTitle>
      <DialogDescription>从 PDF 或 PPTX 的文字生成新的知识世界，并保留来源位置。</DialogDescription>
      <form onSubmit={submit} className="upload-form">
        <div className={`drop-area ${isDropping ? 'is-dropping' : ''}`} onDragOver={event => { event.preventDefault(); setIsDropping(true) }}
          onDragLeave={() => setIsDropping(false)} onDrop={drop}>
          <Upload size={24} />
          <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label="选择课件文件" accept=".pdf,.pptx"
            onChange={event => { select(event.target.files?.[0]); event.target.value = '' }} />
          <Button type="button" variant="outline" disabled={pending} onClick={() => fileInput.current?.click()}>选择文件</Button>
          <small>也可拖到此处 · 最大 12 MB</small>
        </div>
        {selected && <div className="selected-file"><FileText size={17} /><span>{selected.name}</span><button type="button" disabled={pending} aria-label="移除文件" onClick={() => setSelected(null)}><X size={16} /></button></div>}
        {!configured && <p className="upload-note">需要可用的模型服务来生成地图。 <button type="button" onClick={onConfig}>查看配置</button></p>}
        {error && <p role="alert" className="inline-error">{error}</p>}
        {pending && <p role="status" className="upload-note">正在提取课件内容并组织知识，通常需要一段时间。</p>}
        <div className="dialog-actions"><Button type="submit" disabled={pending || !configured || !selected}>{pending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{pending ? '正在生成地图…' : '生成知识地图'}</Button></div>
      </form>
    </DialogContent>
  )
}

function ProgressCard({ world }: { world: World }) {
  const nodes = world.regions.flatMap(region => region.nodes)
  const explored = nodes.filter(node => world.progress[node.id]?.explored).length
  const mastered = nodes.filter(node => world.progress[node.id]?.mastered).length
  const quizzes = nodes.filter(node => node.quiz).length
  return (
    <div className="progress-card" aria-label="学习进度">
      <div><span>探索进度</span><strong>{explored}<small> / {nodes.length}</small></strong></div>
      <Progress aria-label="探索进度" value={explored / nodes.length * 100} />
      <footer><span>测验掌握</span><span>{mastered} / {quizzes}</span></footer>
    </div>
  )
}

function Directory({ world, onNode }: { world: World; onNode: (node: KnowledgeNode, region: Region) => void }) {
  const [query, setQuery] = useState('')
  const filter = query.trim().toLowerCase()
  const results = world.regions.flatMap(region => region.nodes
    .filter(node => [node.title, node.summary, region.title].some(value => value.toLowerCase().includes(filter)))
    .map(node => ({ region, node })))

  return (
    <div className="directory">
      <div className="directory-search"><Search size={17} /><Input aria-label="搜索知识卡片" placeholder="搜索标题、摘要或区域" value={query} onChange={event => setQuery(event.target.value)} /></div>
      <p className="directory-count" aria-live="polite">{results.length} 张卡片</p>
      <div className="directory-grid">{results.map(({ region, node }) => <Card key={node.id} className="directory-card">
        <button type="button" onClick={() => onNode(node, region)}>
          <span><BookOpen size={15} />{region.title}</span><strong>{node.title}</strong><p>{node.summary}</p>
        </button>
      </Card>)}</div>
    </div>
  )
}

export function App() {
  const [list, setList] = useState<WorldSummary[]>([])
  const [world, setWorld] = useState<World | null>(null)
  const [service, setService] = useState<ServiceStatus | null>(null)
  const [region, setRegion] = useState<Region | null>(null)
  const [node, setNode] = useState<KnowledgeNode | null>(null)
  const [focus, setFocus] = useState<{ regionId: string; stamp: number } | null>(null)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [page, setPage] = useState<Citation | null>(null)
  const [sourceError, setSourceError] = useState('')
  const [error, setError] = useState('')
  const [loadingWorld, setLoadingWorld] = useState(true)
  const [boardTab, setBoardTab] = useState('map')
  const [panelTab, setPanelTab] = useState('learn')
  const [expanded, setExpanded] = useState(false)
  const inspector = useRef<HTMLElement>(null)
  const lessonViewport = useRef<HTMLDivElement>(null)
  const latestWorld = useRef(0)
  const sourceRequest = useRef(0)
  const moveStamp = useRef(0)

  function showWorld(next: World) {
    setWorld(next)
    setRegion(null)
    setNode(null)
    setFocus(null)
    setBoardTab('map')
    setPanelTab('learn')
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

  useEffect(() => { void boot() }, [])

  function createWorld(next: World) {
    latestWorld.current++
    setLoadingWorld(false)
    setError('')
    setList(current => [summaryOf(next), ...current.filter(item => item.id !== next.id)])
    showWorld(next)
    setOverlay(null)
  }

  function chooseRegion(next: Region | null) {
    setRegion(next)
    setNode(null)
    setFocus(next ? { regionId: next.id, stamp: ++moveStamp.current } : null)
    setBoardTab('map')
  }

  function updateProgress(worldId: string, nodeId: string, update: NodeProgress) {
    setWorld(current => {
      if (!current || current.id !== worldId) return current
      const previous = current.progress[nodeId]
      if (previous && (previous.attempts > update.attempts || (previous.explored && !update.explored))) return current
      return { ...current, progress: { ...current.progress, [nodeId]: update } }
    })
  }

  function chooseNode(next: KnowledgeNode, area: Region) {
    setRegion(area)
    setNode(next)
    setPanelTab('learn')
    if (window.matchMedia('(max-width: 920px)').matches) {
      requestAnimationFrame(() => inspector.current?.scrollIntoView({ block: 'start' }))
    }
    if (world && !world.progress[next.id]) {
      const id = world.id
      void api.progress(id, next.id, 'open').then(result => updateProgress(id, next.id, result.progress)).catch(() => {})
    }
  }

  async function openSource(number: number) {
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
  }

  const previewRegion = world?.regions.find(area => area.nodes.some(card => card.id === 'inorder')) ?? world?.regions[0]
  const displayRegion = region ?? previewRegion
  const displayNode = node ?? (region ? region.nodes[0] : displayRegion?.nodes.find(card => card.id === 'inorder') ?? displayRegion?.nodes[0])
  const totalCards = world?.regions.reduce((sum, item) => sum + item.nodes.length, 0)

  useEffect(() => {
    lessonViewport.current?.scrollTo({ top: 0 })
  }, [world?.id, displayNode?.id])

  return (
    <div className="workspace-shell">
      <header className="app-header">
        <div className="brand"><span className="brand-mark"><Network size={22} strokeWidth={1.9} /></span><div><strong>知洲</strong><span>KnowTerra</span></div></div>
        <div className="header-actions">
          <Badge variant="secondary" className="model-indicator"><i className={service?.model_configured ? 'connected' : ''} />{service?.model_configured ? '模型已配置' : '本地演示'}</Badge>
          <Button variant="outline" size="sm" onClick={() => setOverlay('settings')}><Settings2 /> 模型配置</Button>
        </div>
      </header>

      {world ? <div className={`workspace-columns ${expanded ? 'inspector-expanded' : ''}`}>
        <aside className="library" aria-label="知识库">
          <div className="library-content">
            <div className="library-heading"><h2>知识世界</h2><span>{list.length}</span></div>
            <div className="world-list">
              {list.map(item => <button className={item.id === world.id ? 'world-entry selected' : 'world-entry'} key={item.id} type="button"
                aria-current={item.id === world.id ? 'page' : undefined} onClick={() => { if (item.id !== world.id) void loadWorld(item.id) }}>
                <i><Map size={17} /></i><span>{item.title}</span>{item.format === 'example' && <Badge variant="secondary">示例</Badge>}
              </button>)}
            </div>
            <Button variant="outline" className="import-button" onClick={() => setOverlay('import')}><Upload /> 导入课件</Button>
            <Separator />
            <section className="library-section" aria-label="知识区域">
              <div className="section-title"><Layers3 size={16} /><h2>知识区域</h2><span>{world.regions.length}</span></div>
              <div className="region-list">
                {world.regions.map((item, index) => {
                  const complete = item.nodes.filter(entry => world.progress[entry.id]?.explored).length
                  return <button key={item.id} className={`region-entry ${region?.id === item.id ? 'selected' : ''}`} type="button" aria-pressed={region?.id === item.id}
                    onClick={() => chooseRegion(item)}><i className={`region-swatch swatch-${index % 7}`} /><span>{item.title}</span><small>{complete}/{item.nodes.length}</small><ChevronDown className="region-chevron" size={12} /></button>
                })}
              </div>
              {region && <div className="sidebar-nodes">{region.nodes.map(item => <button type="button" key={item.id} onClick={() => chooseNode(item, region)} className={node?.id === item.id ? 'selected' : ''}>
                {world.progress[item.id]?.explored ? <Check size={13} /> : <Circle size={10} />}<span>{item.title}</span>
              </button>)}</div>}
            </section>
            <Separator />
            <section className="library-section" aria-label="学习资料">
              <div className="section-title"><FolderOpen size={16} /><h2>学习资料</h2></div>
              <div className="source-summary"><FileText size={15} /><span>{world.filename}</span></div>
            </section>
          </div>
          <ProgressCard world={world} />
        </aside>

        <main className="atlas-main">
          <Tabs value={boardTab} onValueChange={setBoardTab} className="world-tabs">
            <header className="world-banner">
              <div className="world-heading"><h1>{world.title}</h1><p>{world.description}</p></div>
              <div className="world-tools">
                <TabsList aria-label="知识世界视图"><TabsTrigger value="map"><Map />白板</TabsTrigger><TabsTrigger value="directory"><LayoutGrid />卡片目录</TabsTrigger></TabsList>
                <span className="world-meta"><Layers3 size={15} />{world.regions.length} 个分区 · {totalCards} 张卡片</span>
              </div>
            </header>
            <TabsContent value="map" forceMount className="map-workspace data-[state=inactive]:hidden">
              <Atlas key={world.id} world={world} focus={focus} activeRegion={region?.id ?? null} activeNode={node?.id ?? null} onRegion={chooseRegion} onNode={chooseNode} />
            </TabsContent>
            <TabsContent value="directory" className="directory-workspace"><Directory key={world.id} world={world} onNode={chooseNode} /></TabsContent>
          </Tabs>
            {loadingWorld && <div className="map-loading" role="status"><LoaderCircle className="animate-spin" /> 正在打开知识世界…</div>}
            {error && <div className="map-warning" role="alert">{error}</div>}
        </main>

        <aside className="inspector" ref={inspector} aria-label="学习面板">
          <Tabs value={panelTab} onValueChange={setPanelTab} className="inspector-tabs">
            <div className="inspector-bar">
              <TabsList aria-label="学习面板视图"><TabsTrigger value="learn"><BookOpen />学习卡片</TabsTrigger><TabsTrigger value="tutor"><Sparkles />AI 导师</TabsTrigger></TabsList>
              <Button variant="ghost" size="icon" className="inspector-resize" aria-label={expanded ? '恢复面板宽度' : '展开学习面板'} onClick={() => setExpanded(value => !value)}>
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
            </div>
            <TabsContent value="learn" forceMount ref={lessonViewport} className="inspector-learn data-[state=inactive]:hidden">
              {displayNode && displayRegion && <Learning key={`${world.id}:${displayNode.id}`} world={world} region={displayRegion} node={displayNode}
                onSource={number => void openSource(number)} onProgress={updateProgress} />}
            </TabsContent>
            <TabsContent value="tutor" forceMount className="inspector-tutor data-[state=inactive]:hidden">
              <Tutor key={world.id} world={world} region={displayRegion ?? null} node={displayNode ?? null} canChat={Boolean(service?.model_configured)}
                onConfig={() => setOverlay('settings')} onSource={number => void openSource(number)} />
            </TabsContent>
          </Tabs>
        </aside>
      </div> : (
        <main className="empty-workspace">
          {loadingWorld ? <p role="status"><LoaderCircle className="animate-spin" /> 正在加载知洲…</p> : <><p role="alert">{error || '没有可用的知识世界。'}</p><Button onClick={() => void boot()}>重新加载</Button></>}
        </main>
      )}

      <Dialog open={overlay !== null} onOpenChange={open => { if (!open) setOverlay(null) }}>
        {overlay === 'import' && <UploadDialog configured={Boolean(service?.model_configured)} onCreated={createWorld} onConfig={() => setOverlay('settings')} />}
        {overlay === 'settings' && <DialogContent>
          <DialogTitle>模型配置</DialogTitle>
          <DialogDescription>知识地图生成和导师问答使用同一个 OpenAI 兼容模型。</DialogDescription>
          <div className="settings-content">
            <p>把仓库中的 <code>.env.example</code> 复制为 <code>.env</code>，填写这三项后重启后端。</p>
            <dl><dt>KNOWTERRA_MODEL_URL</dt><dd>服务的基础地址或完整 Chat Completions 地址。</dd><dt>KNOWTERRA_MODEL_NAME</dt><dd>服务中已启用的模型名。</dd><dt>KNOWTERRA_API_KEY</dt><dd>模型密钥。若本地服务无鉴权，可留空。</dd></dl>
            <p className="settings-status"><i />{service?.model_configured ? '已读取本地模型配置' : '当前可探索内置示例'}</p>
          </div>
        </DialogContent>}
        {overlay === 'source' && <DialogContent className="source-dialog">
          <DialogTitle>{page ? sourceLabel(page.format, page.number) : '课件来源'}</DialogTitle>
          <DialogDescription>{page?.filename ?? '查看课件中提取的文字。'}</DialogDescription>
          {page ? <div className="source-text">{page.text}</div> : sourceError ? <p role="alert" className="inline-error">{sourceError}</p> : <p role="status">正在读取来源…</p>}
        </DialogContent>}
      </Dialog>
    </div>
  )
}
