import {
  AlertCircle, BookOpen, ChevronsUpDown, FileText, LoaderCircle,
  MessageSquare, Plus, Send, Trash2, X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel,
  SelectSeparator, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import {
  api, errorText, sourceLabel,
  type ChatMessage, type ChatSessionSummary, type Project,
} from '@/lib/api'
import { cn } from '@/lib/utils'

interface TutorProps {
  project: Project
  selectedNodeId: string | null
  draftRequest?: { text: string } | null
  onSelectNodeId: (nodeId: string | null) => void
  canChat: boolean
  onConfig: () => void
  onSource: (materialId: string, page: number) => void
  onClose?: () => void
}

const NO_CARD_VALUE = '__none__'

export function Tutor({
  project,
  selectedNodeId,
  draftRequest,
  onSelectNodeId,
  canChat,
  onConfig,
  onSource,
  onClose,
}: TutorProps) {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadingSessions, setLoadingSessions] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    if (draftRequest) setDraft(draftRequest.text)
  }, [draftRequest])

  const nodeTitleMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const region of project.regions) {
      for (const node of region.nodes) {
        map.set(node.id, node.title)
      }
    }
    return map
  }, [project.regions])

  const activeSession = sessions.find(item => item.id === activeSessionId) ?? null

  const openSession = useCallback(async (sessionId: string) => {
    setActiveSessionId(sessionId)
    setLoadingMessages(true)
    setError('')
    try {
      const detail = await api.session(project.id, sessionId)
      setMessages(detail.messages)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLoadingMessages(false)
    }
  }, [project.id])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoadingSessions(true)
      setError('')
      try {
        const list = await api.sessions(project.id)
        if (cancelled) return
        setSessions(list)
        if (list.length > 0) {
          await openSession(list[0].id)
        } else {
          setActiveSessionId(null)
          setMessages([])
        }
      } catch (cause) {
        if (!cancelled) setError(errorText(cause))
      } finally {
        if (!cancelled) setLoadingSessions(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [project.id, openSession])

  useEffect(() => {
    if (messages.length || busy) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages.length, busy, error])

  function startNewConversation() {
    if (busy) return
    setActiveSessionId(null)
    setMessages([])
    setError('')
  }

  async function removeSession(sessionId: string) {
    if (busy) return
    setError('')
    try {
      await api.deleteSession(project.id, sessionId)
      const remaining = sessions.filter(item => item.id !== sessionId)
      setSessions(remaining)
      if (activeSessionId === sessionId) {
        if (remaining.length > 0) {
          await openSession(remaining[0].id)
        } else {
          setActiveSessionId(null)
          setMessages([])
        }
      }
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || !canChat || inFlight.current) return
    inFlight.current = true
    setDraft('')
    setError('')
    setBusy(true)

    const optimisticUser: ChatMessage = {
      id: `pending-${Date.now()}`,
      role: 'user',
      text: question,
      node_id: selectedNodeId,
      citations: [],
      created_at: new Date().toISOString(),
    }
    const previousMessages = messages
    setMessages([...previousMessages, optimisticUser])

    try {
      let sessionId = activeSessionId
      if (!sessionId) {
        const created = await api.createSession(project.id)
        sessionId = created.id
        setActiveSessionId(sessionId)
        setSessions(current => [created, ...current])
      }
      const result = await api.sendMessage(project.id, sessionId, question, selectedNodeId)
      setMessages([...previousMessages, result.user_message, result.assistant_message])
      setSessions(current => [
        result.session,
        ...current.filter(item => item.id !== result.session.id),
      ])
    } catch (cause) {
      setError(errorText(cause))
      setMessages(previousMessages)
      setDraft(question)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const singleMaterial = project.materials.length <= 1

  return (
    <aside className="flex h-full min-h-0 flex-col bg-background" aria-label="问答">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 min-w-0 max-w-full justify-start gap-1.5 px-2 font-medium"
                disabled={loadingSessions || busy}
              >
                <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate text-xs sm:text-sm">
                  {activeSession ? activeSession.title : '新对话'}
                </span>
                <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuItem onClick={startNewConversation} className="gap-2">
                <Plus className="size-3.5" />
                <span>新建对话</span>
              </DropdownMenuItem>
              {sessions.length > 0 && <DropdownMenuSeparator />}
              {sessions.map(item => (
                <DropdownMenuItem
                  key={item.id}
                  onClick={() => { if (item.id !== activeSessionId) void openSession(item.id) }}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className={cn('truncate text-xs', item.id === activeSessionId && 'font-semibold')}>
                      {item.title}
                    </div>
                    <div className="text-[10px] text-muted-foreground">{item.message_count} 条消息</div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`删除会话 ${item.title}`}
                    className="size-5 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={event => {
                      event.stopPropagation()
                      void removeSession(item.id)
                    }}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="新建对话"
            disabled={busy}
            onClick={startNewConversation}
          >
            <Plus className="size-4" />
          </Button>
          {onClose && (
            <Button variant="ghost" size="icon-sm" aria-label="关闭" onClick={onClose}>
              <X className="size-4" />
            </Button>
          )}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 px-4 py-4">
        <div className="space-y-3" aria-live="polite">
          {!messages.length && !canChat && !loadingMessages && (
            <Button type="button" variant="outline" size="sm" onClick={onConfig}>
              模型配置
            </Button>
          )}

          {loadingMessages && (
            <div className="flex items-center justify-center py-6 text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
            </div>
          )}

          {!loadingMessages && messages.map(message => {
            const cardTitle = message.node_id ? nodeTitleMap.get(message.node_id) : null
            return (
              <Card
                key={message.id}
                className={
                  message.role === 'user'
                    ? 'ml-6 gap-2 border-primary bg-primary py-2.5 text-primary-foreground shadow-none'
                    : 'mr-2 gap-2 bg-muted/40 py-2.5 shadow-none'
                }
              >
                <CardContent className="space-y-2 px-3.5 text-sm">
                  {message.role === 'user' && cardTitle && (
                    <Badge variant="secondary" className="max-w-full gap-1 text-[10px]">
                      <BookOpen className="size-3 shrink-0" />
                      <span className="truncate">{cardTitle}</span>
                    </Badge>
                  )}
                  <p className="whitespace-pre-line break-words leading-relaxed">{message.text}</p>
                  {!!message.citations?.length && (
                    <div className="flex flex-wrap gap-1.5">
                      {message.citations.map((cite, idx) => (
                        <Button
                          key={`${cite.material_id}-${cite.page}-${idx}`}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onSource(cite.material_id, cite.page)}
                        >
                          <FileText className="size-3" />
                          <span className="max-w-[160px] truncate">
                            {singleMaterial
                              ? sourceLabel(cite.format, cite.page)
                              : `${cite.filename} · ${sourceLabel(cite.format, cite.page)}`}
                          </span>
                        </Button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}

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
      <form className="space-y-2 p-3" onSubmit={submit}>
        <div className="flex items-center gap-2">
          <Select
            value={selectedNodeId && nodeTitleMap.has(selectedNodeId) ? selectedNodeId : NO_CARD_VALUE}
            onValueChange={val => onSelectNodeId(val === NO_CARD_VALUE ? null : val)}
            disabled={busy}
          >
            <SelectTrigger size="sm" className="w-full text-xs" aria-label="关联知识卡片">
              <div className="flex min-w-0 items-center gap-1.5">
                <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent position="popper" className="max-h-72">
              <SelectItem value={NO_CARD_VALUE} className="text-xs">
                不关联卡片（全工程范围）
              </SelectItem>
              <SelectSeparator />
              {project.regions.map(region => (
                <SelectGroup key={region.id}>
                  <SelectLabel>{region.title}</SelectLabel>
                  {region.nodes.map(node => (
                    <SelectItem key={node.id} value={node.id} className="text-xs">
                      {node.title}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-end gap-2">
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
        </div>
      </form>
    </aside>
  )
}
