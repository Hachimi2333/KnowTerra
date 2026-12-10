import {
  AlertCircle, CheckCircle2, FileText, FolderPlus, LoaderCircle, Search, Upload, X,
} from 'lucide-react'
import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  api, errorText, sourceLabel,
  type Citation, type MaterialDetail, type Project, type ProjectStreamEvent, type ServiceStatus,
} from '@/lib/api'
import { firstCourseId, type CourseTaxonomy } from '@/lib/course-taxonomy'
import { cn } from '@/lib/utils'

const MAX_FILES = 8
const MAX_FILE_BYTES = 12 * 1024 * 1024

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface CreateProjectDialogProps {
  configured: boolean
  activeModel?: string
  availableModels?: string[]
  taxonomy: CourseTaxonomy
  defaultCourseId: string
  onCreated: (project: Project, targetCourseId: string) => void
  onConfig: () => void
}

export function CreateProjectDialog({
  configured,
  activeModel = '',
  availableModels = [],
  taxonomy,
  defaultCourseId,
  onCreated,
  onConfig,
}: CreateProjectDialogProps) {
  const [title, setTitle] = useState('')
  const [courseId, setCourseId] = useState(() => defaultCourseId || firstCourseId(taxonomy))
  const [modelName, setModelName] = useState(() => activeModel || availableModels[0] || '')
  const [files, setFiles] = useState<File[]>([])
  const [step, setStep] = useState<'form' | 'progress'>('form')
  const [percent, setPercent] = useState(0)
  const [stageEvent, setStageEvent] = useState<ProjectStreamEvent | null>(null)
  const [error, setError] = useState('')
  const [isDropping, setIsDropping] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)

  function addFiles(incoming: FileList | null) {
    if (!incoming || inFlight.current) return
    setError('')
    const next = [...files]
    for (const file of Array.from(incoming)) {
      if (!/\.(pdf|pptx)$/i.test(file.name)) {
        setError(`「${file.name}」不受支持，仅支持 PDF / PPTX`)
        continue
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`「${file.name}」超过 12 MB`)
        continue
      }
      if (!file.size) {
        setError(`「${file.name}」文件为空`)
        continue
      }
      const duplicate = next.some(item => item.name === file.name && item.size === file.size)
      if (!duplicate) {
        if (next.length >= MAX_FILES) {
          setError(`单个课件最多导入 ${MAX_FILES} 份资料`)
          break
        }
        next.push(file)
      }
    }
    setFiles(next)
  }

  function removeFile(index: number) {
    if (inFlight.current) return
    setFiles(current => current.filter((_, idx) => idx !== index))
    setError('')
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setIsDropping(false)
    addFiles(event.dataTransfer.files)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!files.length || inFlight.current || !configured) return
    inFlight.current = true
    setError('')
    setStep('progress')
    setPercent(8)
    setStageEvent({ stage: 'extracting', current: 1, total: files.length, filename: files[0].name, percent: 8 })
    try {
      const created = await api.createProjectStream(title, files, evt => {
        setStageEvent(evt)
        if ('percent' in evt) setPercent(evt.percent)
      }, undefined, modelName || undefined)
      onCreated(created, courseId || firstCourseId(taxonomy))
    } catch (cause) {
      setError(errorText(cause))
      setStep('form')
    } finally {
      inFlight.current = false
    }
  }

  const busy = step === 'progress'
  const currentStage = stageEvent?.stage ?? 'extracting'
  const stages = [
    {
      key: 'extracting',
      label: stageEvent?.stage === 'extracting'
        ? `解析资料 (${stageEvent.current}/${stageEvent.total})：${stageEvent.filename}`
        : '解析上传资料',
      done: currentStage === 'generating' || currentStage === 'saving' || currentStage === 'done',
      active: currentStage === 'extracting',
    },
    {
      key: 'generating',
      label: 'AI 构建知识图谱与学习卡片',
      done: currentStage === 'saving' || currentStage === 'done',
      active: currentStage === 'generating',
    },
    {
      key: 'saving',
      label: '保存课件并初始化学习环境',
      done: currentStage === 'done',
      active: currentStage === 'saving',
    },
  ]

  return (
    <DialogContent
      className="sm:max-w-lg"
      onInteractOutside={event => { if (busy) event.preventDefault() }}
      onEscapeKeyDown={event => { if (busy) event.preventDefault() }}
      showCloseButton={!busy}
    >
      <DialogHeader>
        <div className="flex items-center justify-between gap-2">
          <DialogTitle>新建课件</DialogTitle>
          <Badge variant="outline" className="text-xs font-normal">
            {busy ? '步骤 2 / 2' : '步骤 1 / 2'}
          </Badge>
        </div>
      </DialogHeader>

      {step === 'form' ? (
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-title" className="text-xs">课件名称（可选）</Label>
              <Input
                id="project-title"
                value={title}
                maxLength={80}
                placeholder="留空则由 AI 自动命名"
                onChange={event => setTitle(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-course" className="text-xs">所属课程</Label>
              <Select value={courseId} onValueChange={setCourseId}>
                <SelectTrigger id="project-course" className="w-full">
                  <SelectValue placeholder="选择课程" />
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
          </div>

          {availableModels.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="project-model" className="text-xs">生成模型</Label>
              <Select value={modelName} onValueChange={setModelName}>
                <SelectTrigger id="project-model" className="w-full">
                  <SelectValue placeholder="选择模型" />
                </SelectTrigger>
                <SelectContent position="popper">
                  {availableModels.map(item => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-xs">上传资料（支持多份 PDF / PPTX）</Label>
            <Card
              className={cn(
                'border-dashed py-5 shadow-none transition-colors',
                isDropping ? 'border-primary bg-accent' : 'bg-muted/30'
              )}
              onDragOver={event => { event.preventDefault(); setIsDropping(true) }}
              onDragLeave={() => setIsDropping(false)}
              onDrop={drop}
            >
              <CardContent className="flex flex-col items-center justify-center gap-2.5 px-4 text-center">
                <Upload className="size-5 text-muted-foreground" />
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="选择资料文件"
                  accept=".pdf,.pptx"
                  onChange={event => { addFiles(event.target.files); event.target.value = '' }}
                />
                <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                  添加资料文件
                </Button>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <Badge variant="outline">PDF</Badge>
                  <Badge variant="outline">PPTX</Badge>
                  <Badge variant="outline">单文件 ≤ 12 MB</Badge>
                  <Badge variant="outline">最多 {MAX_FILES} 份</Badge>
                </div>
              </CardContent>
            </Card>
          </div>

          {!!files.length && (
            <ScrollArea className="max-h-40 rounded-md border p-2">
              <div className="space-y-1.5">
                {files.map((file, index) => (
                  <div
                    key={`${file.name}-${file.size}`}
                    className="flex items-center gap-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-sm"
                  >
                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">{file.name}</span>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {formatFileSize(file.size)}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`移除 ${file.name}`}
                      onClick={() => removeFile(index)}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}

          {!configured && (
            <Alert>
              <AlertCircle className="size-4" />
              <AlertTitle className="flex items-center justify-between gap-2">
                <span>未配置模型</span>
                <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onConfig}>
                  配置
                </Button>
              </AlertTitle>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button type="submit" disabled={!configured || !files.length}>
              <FolderPlus className="size-4" />
              创建并生成 ({files.length})
            </Button>
          </DialogFooter>
        </form>
      ) : (
        <div className="space-y-5 py-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                {title.trim() || '正在生成知识课件'}
              </span>
              <span className="tabular-nums text-muted-foreground">{percent}%</span>
            </div>
            <Progress value={percent} className="h-2" />
          </div>

          <div className="space-y-2.5">
            {stages.map(item => (
              <div
                key={item.key}
                className={cn(
                  'flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-xs transition-colors',
                  item.active ? 'border-primary/50 bg-accent/40 text-foreground' : 'text-muted-foreground'
                )}
              >
                {item.done ? (
                  <CheckCircle2 className="size-4 shrink-0 text-primary" />
                ) : item.active ? (
                  <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" />
                ) : (
                  <span className="size-4 shrink-0 rounded-full border border-muted-foreground/40" />
                )}
                <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </DialogContent>
  )
}

interface SettingsDialogProps {
  configured: boolean
  activeModel?: string
  availableModels?: string[]
  onModelUpdated?: (status: ServiceStatus) => void
}

export function SettingsDialog({
  configured,
  activeModel = '',
  availableModels = [],
  onModelUpdated,
}: SettingsDialogProps) {
  const [selected, setSelected] = useState(activeModel)
  const [customModel, setCustomModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function applyModel(model: string) {
    const clean = model.trim()
    if (!clean || busy) return
    setBusy(true)
    setError('')
    try {
      const next = await api.selectModel(clean)
      setSelected(next.model_name ?? clean)
      setCustomModel('')
      onModelUpdated?.(next)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>模型配置</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 text-sm">
        {configured && (
          <div className="space-y-3 rounded-md border bg-muted/25 p-3">
            {availableModels.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="active-model-select" className="text-xs">当前激活模型</Label>
                <Select
                  value={selected || activeModel}
                  disabled={busy}
                  onValueChange={val => void applyModel(val)}
                >
                  <SelectTrigger id="active-model-select" className="w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {availableModels.map(item => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <form
              className="flex items-end gap-2"
              onSubmit={event => {
                event.preventDefault()
                void applyModel(customModel)
              }}
            >
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="add-model-input" className="text-xs">新增并切换同接口模型</Label>
                <Input
                  id="add-model-input"
                  value={customModel}
                  maxLength={120}
                  disabled={busy}
                  placeholder="输入模型 ID，如 openPangu-2.1-Pro"
                  className="bg-background text-xs"
                  onChange={event => setCustomModel(event.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={busy || !customModel.trim()}>
                {busy ? '切换中...' : '添加并启用'}
              </Button>
            </form>

            {error && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        )}

        <div className="overflow-hidden rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[190px]">环境变量</TableHead>
                <TableHead>用途</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_MODEL_URL</TableCell>
                <TableCell className="text-xs text-muted-foreground">OpenAI Compatible URL</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_MODEL_NAME</TableCell>
                <TableCell className="text-xs text-muted-foreground">默认激活模型</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_MODELS</TableCell>
                <TableCell className="text-xs text-muted-foreground">可选模型列表（逗号分隔）</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_API_KEY</TableCell>
                <TableCell className="text-xs text-muted-foreground">API Key</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <Alert>
          {configured ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
          <AlertTitle>{configured ? `已配置 · ${activeModel || '在线模型'}` : '未配置'}</AlertTitle>
        </Alert>
      </div>
    </DialogContent>
  )
}

interface SourceDialogProps {
  page: Citation | null
  error: string
}

export function SourceDialog({ page, error }: SourceDialogProps) {
  return (
    <DialogContent className="sm:max-w-xl">
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="truncate">
            {page ? `${page.filename} · ${sourceLabel(page.format, page.number)}` : '来源'}
          </DialogTitle>
          {page && (
            <Badge variant="secondary">
              {page.format === 'example' ? '示例' : page.format.toUpperCase()}
            </Badge>
          )}
        </div>
      </DialogHeader>
      {page ? (
        <ScrollArea className="max-h-[55dvh] rounded-md border bg-muted/30 p-4">
          {page.image_url && (
            <a href={page.image_url} target="_blank" rel="noreferrer" aria-label={`放大课件第 ${page.number} 页`}>
              <img src={page.image_url} alt={`课件第 ${page.number} 页原图`} className="mb-3 w-full rounded border" />
            </a>
          )}
          <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{page.text}</p>
        </ScrollArea>
      ) : error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : (
        <div className="flex items-center justify-center py-6 text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
        </div>
      )}
    </DialogContent>
  )
}

interface MaterialDialogProps {
  material: MaterialDetail | null
  error: string
}

export function MaterialDialog({ material, error }: MaterialDialogProps) {
  const [query, setQuery] = useState('')
  const filteredPages = useMemo(() => {
    if (!material) return []
    const needle = query.trim().toLowerCase()
    if (!needle) return material.pages
    return material.pages.filter(page => (
      String(page.number) === needle || page.text.toLowerCase().includes(needle)
    ))
  }, [material, query])

  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2 pr-6">
          <DialogTitle className="truncate">{material ? material.filename : '资料详情'}</DialogTitle>
          {material && (
            <>
              <Badge variant="secondary">
                {material.format === 'example' ? '示例' : material.format.toUpperCase()}
              </Badge>
              <Badge variant="outline">{material.page_count} 页</Badge>
            </>
          )}
        </div>
      </DialogHeader>

      {material ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="搜索页码或关键词..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          <ScrollArea className="h-[58dvh] pr-3">
            <div className="space-y-3">
              {filteredPages.map(page => (
                <Card key={page.number} className="gap-2 bg-muted/20 py-3 shadow-none">
                  <CardContent className="space-y-1.5 px-4">
                    <Badge variant="outline" className="text-[11px]">
                      {sourceLabel(material.format, page.number)}
                    </Badge>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-foreground">{page.text}</p>
                  </CardContent>
                </Card>
              ))}
              {!filteredPages.length && (
                <div className="py-8 text-center text-xs text-muted-foreground">无匹配内容</div>
              )}
            </div>
          </ScrollArea>
        </div>
      ) : error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : (
        <div className="flex items-center justify-center py-8 text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
        </div>
      )}
    </DialogContent>
  )
}
