import { BookOpen, FileText, LoaderCircle, Send, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, errorText, sourceLabel, type ChatMessage, type KnowledgeNode, type Region, type World } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface TutorProps {
  world: World
  region: Region | null
  node: KnowledgeNode | null
  canChat: boolean
  onConfig: () => void
  onSource: (page: number) => void
}

export function Tutor({ world, region, node, canChat, onConfig, onSource }: TutorProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const thread = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const inFlight = useRef(false)
  const context = node?.title ?? region?.title ?? world.title
  const prompts = node
    ? [`用一个例子解释${node.title}`, `复习${node.title}时容易忽略什么？`]
    : [`怎么开始学习${context}？`, `请梳理${context}的核心概念`]

  useEffect(() => {
    const element = thread.current
    if (element && messages.length) element.scrollTop = element.scrollHeight
  }, [messages, busy, error])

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
    <aside className="tutor" aria-label="AI 学习导师">
      <div className="tutor-heading"><span className="tutor-icon"><Sparkles size={20} /></span><div><h2>AI 学习导师</h2><p>可以查看回答使用的课件原文</p></div></div>
      <div className="tutor-context"><BookOpen size={15} /><span>{context}</span><small>{node ? '当前卡片' : region ? '当前区域' : '当前世界'}</small></div>
      <div className="tutor-thread" ref={thread} aria-live="polite">
        {!messages.length && (
          <div className="tutor-welcome">
            <h3>想了解什么？</h3>
            {canChat ? <p>可以问一个概念、一个例子，或从哪里开始学。</p> : <p>配置模型后，可以基于当前卡片和课件提出问题。</p>}
            <div className="tutor-suggestions">
              {canChat ? prompts.map(prompt => (
                <Button variant="outline" type="button" key={prompt} onClick={() => { setDraft(prompt); input.current?.focus() }}>
                  <span>{prompt}</span>
                </Button>
              )) : <Button variant="outline" size="sm" onClick={onConfig}>查看模型配置</Button>}
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`chat-message ${message.role}`}>
            {message.role === 'assistant' && <span className="chat-label">知洲导师</span>}
            <p>{message.text}</p>
            {!!message.citations?.length && <div className="chat-citations">
              {message.citations.map(page => <Button variant="outline" size="sm" type="button" key={page} onClick={() => onSource(page)}><FileText />{sourceLabel(world.format, page)}</Button>)}
            </div>}
          </div>
        ))}
        {busy && <div className="tutor-thinking"><LoaderCircle className="animate-spin" size={16} /> 正在查阅课件并组织回答</div>}
        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
      <form className="tutor-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="tutor-question">向导师提问</label>
        <Textarea id="tutor-question" rows={2} ref={input} value={draft} maxLength={1500} disabled={!canChat || busy}
          placeholder={canChat ? '向导师提问…' : '配置模型后提问'} onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} />
        <Button type="submit" size="icon" aria-label="发送问题" disabled={!canChat || busy || !draft.trim()}><Send /></Button>
      </form>
    </aside>
  )
}
