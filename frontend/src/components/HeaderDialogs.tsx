import { AlertCircle, CheckCircle2, FileText, LoaderCircle, Upload, X } from 'lucide-react'
import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DialogContent, DialogFooter, DialogHeader, DialogTitle,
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
    if (!/\.(pdf|pptx)$/i.test(file.name)) return setError('仅支持 PDF / PPTX')
    if (file.size > 12 * 1024 * 1024) return setError('文件超过 12 MB')
    if (!file.size) return setError('文件为空')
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
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <Card
          className={cn(
            'border-dashed py-6 shadow-none transition-colors',
            isDropping ? 'border-primary bg-accent' : 'bg-muted/30'
          )}
          onDragOver={event => { event.preventDefault(); setIsDropping(true) }}
          onDragLeave={() => setIsDropping(false)}
          onDrop={drop}
        >
          <CardContent className="flex flex-col items-center justify-center gap-3 px-4 text-center">
            <Upload className="size-5 text-muted-foreground" />
            <input
              ref={fileInput}
              type="file"
              className="sr-only"
              tabIndex={-1}
              aria-label="选择文件"
              accept=".pdf,.pptx"
              onChange={event => { select(event.target.files?.[0]); event.target.value = '' }}
            />
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileInput.current?.click()}>
              选择文件
            </Button>
            <div className="flex items-center gap-1.5">
              <Badge variant="outline">PDF</Badge>
              <Badge variant="outline">PPTX</Badge>
              <Badge variant="outline">≤ 12 MB</Badge>
            </div>
          </CardContent>
        </Card>

        {selected && (
          <Card className="py-2 shadow-none">
            <CardContent className="flex items-center gap-2 px-3 text-sm">
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{selected.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={pending}
                aria-label="移除"
                onClick={() => setSelected(null)}
              >
                <X className="size-3.5" />
              </Button>
            </CardContent>
          </Card>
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
          <Button type="submit" disabled={pending || !configured || !selected}>
            {pending ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {pending ? '处理中' : '导入'}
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
      </DialogHeader>
      <div className="space-y-4 text-sm">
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
                <TableCell className="text-xs text-muted-foreground">Model Name</TableCell>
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
          <AlertTitle>{configured ? '已配置' : '未配置'}</AlertTitle>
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
          <DialogTitle>{page ? sourceLabel(page.format, page.number) : '来源'}</DialogTitle>
          {page && <Badge variant="secondary">{page.format.toUpperCase()}</Badge>}
        </div>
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
        <div className="flex items-center justify-center py-6 text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
        </div>
      )}
    </DialogContent>
  )
}
