import { AlertCircle, BookOpen, FileText, LoaderCircle, MessageSquare, Send, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { api, errorText, sourceLabel, type ChatMessage, type KnowledgeNode, type Region, type World } from '@/lib/api'

interface TutorProps {
  world: World
  region: Region | null
  node: KnowledgeNode | null
  canChat: boolean
  onConfig: () => void
  onSource: (page: number) => void
  onClose?: () => void
}

export function Tutor({ world, region, node, canChat, onConfig, onSource, onClose }: TutorProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)

  const context = node?.title ?? region?.title ?? world.title

  useEffect(() => {
    if (messages.length || busy) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages.length, busy, error])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || !canChat || inFlight.current) return
    inFlight.current = true
    const history = messages
    setMessages([...history, { role: 'user', text: question }])
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const answer = await api.chat(world.id, question, node?.id ?? null, region?.id ?? null, history)
      setMessages(current => [...current, { role: 'assistant', ...answer }])
    } catch (cause) {
      setError(errorText(cause))
      setMessages(history)
      setDraft(question)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
    <aside className="flex h-full min-h-0 flex-col bg-background" aria-label="问答">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
          <h2 className="truncate text-sm font-semibold">问答</h2>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon-sm" aria-label="关闭" onClick={onClose}>
            <X className="size-4" />
          </Button>
        )}
      </div>

      <div className="border-b bg-muted/30 px-4 py-2">
        <div className="flex items-center gap-2 text-xs">
          <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium">{context}</span>
          <Badge variant="outline" className="shrink-0 text-[10px]">
            {node ? '卡片' : region ? '区域' : '世界'}
          </Badge>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 px-4 py-4">
        <div className="space-y-3" aria-live="polite">
          {!messages.length && !canChat && (
            <Button type="button" variant="outline" size="sm" onClick={onConfig}>
              模型配置
            </Button>
          )}

          {messages.map((message, index) => (
            <Card
              key={index}
              className={
                message.role === 'user'
                  ? 'ml-6 gap-2 border-primary bg-primary py-2.5 text-primary-foreground shadow-none'
                  : 'mr-2 gap-2 bg-muted/40 py-2.5 shadow-none'
              }
            >
              <CardContent className="space-y-2 px-3.5 text-sm">
                <p className="whitespace-pre-line break-words leading-relaxed">{message.text}</p>
                {!!message.citations?.length && (
                  <div className="flex flex-wrap gap-1.5">
                    {message.citations.map(page => (
                      <Button
                        key={page}
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onSource(page)}
                      >
                        <FileText className="size-3" />
                        {sourceLabel(world.format, page)}
                      </Button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}

          {busy && (
            <div className="flex items-center px-1 py-2 text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <Separator />
      <form className="flex items-end gap-2 p-3" onSubmit={submit}>
        <Label className="sr-only" htmlFor="tutor-question">输入问题</Label>
        <Textarea
          id="tutor-question"
          rows={2}
          value={draft}
          maxLength={1500}
          disabled={!canChat || busy}
          placeholder="输入问题..."
          className="min-h-[56px] resize-none text-sm"
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <Button type="submit" size="icon" aria-label="发送" disabled={!canChat || busy || !draft.trim()}>
          <Send className="size-4" />
        </Button>
      </form>
    </aside>
  )
}
