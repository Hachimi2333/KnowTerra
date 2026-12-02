import { AlertCircle, BookOpen, FileText, LoaderCircle, Send, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { api, errorText, sourceLabel, type ChatMessage, type KnowledgeNode, type Region, type World } from '@/lib/api'
import { cn } from '@/lib/utils'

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
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const inFlight = useRef(false)

  const context = node?.title ?? region?.title ?? world.title
  const prompts = node
    ? [`用一个例子解释${node.title}`, `复习${node.title}时容易忽略什么？`]
    : [`怎么开始学习${context}？`, `请梳理${context}的核心概念`]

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
    <aside className="flex h-full min-h-0 flex-col bg-background" aria-label="AI 学习导师">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted">
            <Sparkles className="size-4 text-foreground" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">AI 学习导师</h2>
            <p className="truncate text-xs text-muted-foreground">基于当前卡片与课件原文解答</p>
          </div>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon-sm" aria-label="收起导师面板" onClick={onClose}>
            <X className="size-4" />
          </Button>
        )}
      </div>

      <div className="border-b bg-muted/30 px-4 py-2">
        <div className="flex items-center gap-2 text-xs">
          <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium">{context}</span>
          <Badge variant="outline" className="shrink-0 text-[10px]">
            {node ? '当前卡片' : region ? '当前区域' : '当前世界'}
          </Badge>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 px-4 py-4">
        <div className="space-y-3" aria-live="polite">
          {!messages.length && (
            <Card className="gap-3 border-dashed py-4 shadow-none">
              <CardContent className="space-y-3 px-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold">想了解什么？</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {canChat
                      ? '可以针对当前文档卡片追问概念、例子或易错点，回答会附带课件来源页码。'
                      : '配置模型后，即可基于当前卡片与课件内容随时提问。'}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  {canChat ? (
                    prompts.map(prompt => (
                      <Button
                        key={prompt}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-auto justify-start whitespace-normal py-2 text-left text-xs font-normal"
                        onClick={() => {
                          setDraft(prompt)
                          inputRef.current?.focus()
                        }}
                      >
                        {prompt}
                      </Button>
                    ))
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={onConfig}>
                      查看模型配置
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {messages.map((message, index) => (
            <div
              key={index}
              className={cn(
                'flex flex-col gap-1.5 rounded-lg px-3.5 py-2.5 text-sm',
                message.role === 'user'
                  ? 'ml-6 bg-primary text-primary-foreground'
                  : 'mr-2 border bg-muted/40 text-foreground'
              )}
            >
              {message.role === 'assistant' && (
                <span className="text-[11px] font-semibold text-muted-foreground">知洲导师</span>
              )}
              <p className="whitespace-pre-line break-words leading-relaxed">{message.text}</p>
              {!!message.citations?.length && (
                <div className="mt-1 flex flex-wrap gap-1.5 pt-1">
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
            </div>
          ))}

          {busy && (
            <div className="flex items-center gap-2 px-1 py-2 text-xs text-muted-foreground">
              <LoaderCircle className="size-3.5 animate-spin" />
              <span>正在查阅课件并组织回答…</span>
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
        <label className="sr-only" htmlFor="tutor-question">向导师提问</label>
        <Textarea
          id="tutor-question"
          ref={inputRef}
          rows={2}
          value={draft}
          maxLength={1500}
          disabled={!canChat || busy}
          placeholder={canChat ? '向导师提问… (Enter 发送)' : '配置模型后提问'}
          className="min-h-[56px] resize-none text-sm"
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <Button type="submit" size="icon" aria-label="发送问题" disabled={!canChat || busy || !draft.trim()}>
          <Send className="size-4" />
        </Button>
      </form>
    </aside>
  )
}
