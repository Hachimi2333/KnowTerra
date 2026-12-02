import { AlertCircle, CheckCircle2, FileText, LoaderCircle, Sparkles, Upload, X } from 'lucide-react'
import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, errorText, sourceLabel, type Citation, type World } from '@/lib/api'
import { cn } from '@/lib/utils'

interface UploadDialogProps {
  configured: boolean
  onCreated: (world: World) => void
  onConfig: () => void
}

export function UploadDialog({ configured, onCreated, onConfig }: UploadDialogProps) {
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
    <DialogContent
      onInteractOutside={event => { if (pending) event.preventDefault() }}
      onEscapeKeyDown={event => { if (pending) event.preventDefault() }}
      showCloseButton={!pending}
    >
      <DialogHeader>
        <DialogTitle>导入课件</DialogTitle>
        <DialogDescription>从 PDF 或 PPTX 的文字生成新的知识世界，并保留来源位置。</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div
          className={cn(
            'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center transition-colors',
            isDropping ? 'border-primary bg-accent' : 'border-border bg-muted/40'
          )}
          onDragOver={event => { event.preventDefault(); setIsDropping(true) }}
          onDragLeave={() => setIsDropping(false)}
          onDrop={drop}
        >
          <Upload className="size-6 text-muted-foreground" />
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-label="选择课件文件"
            accept=".pdf,.pptx"
            onChange={event => { select(event.target.files?.[0]); event.target.value = '' }}
          />
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileInput.current?.click()}>
            选择文件
          </Button>
          <p className="text-xs text-muted-foreground">也可拖到此处 · 支持 PDF / PPTX · 最大 12 MB</p>
        </div>

        {selected && (
          <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{selected.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={pending}
              aria-label="移除文件"
              onClick={() => setSelected(null)}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        )}

        {!configured && (
          <Alert>
            <AlertCircle className="size-4" />
            <AlertTitle>未配置模型服务</AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-2">
              <span>需要可用的模型服务来生成知识地图。</span>
              <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onConfig}>
                查看配置
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {pending && (
          <Alert>
            <LoaderCircle className="size-4 animate-spin" />
            <AlertDescription>正在提取课件内容并组织知识，通常需要一段时间…</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="submit" disabled={pending || !configured || !selected}>
            {pending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
            {pending ? '正在生成地图…' : '生成知识地图'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

export function SettingsDialog({ configured }: { configured: boolean }) {
  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>模型配置</DialogTitle>
        <DialogDescription>知识地图生成和导师问答使用同一个 OpenAI 兼容模型。</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          把仓库中的 <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">.env.example</code> 复制为{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">.env</code>，填写以下环境变量后重启后端即可启用。
        </p>
        <div className="overflow-hidden rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[190px]">变量名</TableHead>
                <TableHead>说明</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_MODEL_URL</TableCell>
                <TableCell className="text-xs text-muted-foreground">服务的基础地址或完整 Chat Completions 地址</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_MODEL_NAME</TableCell>
                <TableCell className="text-xs text-muted-foreground">服务中已启用的模型名称</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-mono text-xs">KNOWTERRA_API_KEY</TableCell>
                <TableCell className="text-xs text-muted-foreground">模型密钥，若本地服务无鉴权可留空</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <Alert>
          {configured ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
          <AlertTitle>{configured ? '模型已就绪' : '当前为本地演示模式'}</AlertTitle>
          <AlertDescription>
            {configured ? '后端已成功读取本地模型配置，支持导入课件与 AI 导师问答。' : '未检测到模型密钥或地址，目前可完整浏览内置数据结构示例。'}
          </AlertDescription>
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
        <div className="flex items-center gap-2">
          <DialogTitle>{page ? sourceLabel(page.format, page.number) : '课件来源'}</DialogTitle>
          {page && <Badge variant="secondary">{page.format.toUpperCase()}</Badge>}
        </div>
        <DialogDescription>{page?.filename ?? '查看课件中提取的文字。'}</DialogDescription>
      </DialogHeader>
      {page ? (
        <ScrollArea className="max-h-[55dvh] rounded-md border bg-muted/30 p-4">
          <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{page.text}</p>
        </ScrollArea>
      ) : error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          <span>正在读取来源…</span>
        </div>
      )}
    </DialogContent>
  )
}
