import { BookOpen, Check, CircleHelp, FileText, FlaskConical, Layers3 } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, errorText, sourceLabel, type Block, type KnowledgeNode, type NodeProgress, type Region, type World } from '@/lib/api'
import { BuiltInLab, GuidedDiagram, builtInLabs } from './Labs'

const Formula = lazy(() => import('./Formula'))

function ContentBlock({ block }: { block: Block }) {
  return (
    <section className="lesson-block">
      <h3>{block.title}</h3>
      {block.type === 'steps' || block.type === 'diagram' ? <GuidedDiagram block={block} /> : (
        <>
          {block.type === 'formula' && <Suspense fallback={<code>{block.latex}</code>}><Formula latex={block.latex} /></Suspense>}
          <p>{block.text}</p>
        </>
      )}
    </section>
  )
}

interface LearningProps {
  world: World
  region: Region
  node: KnowledgeNode
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
}

export function Learning({ world, region, node, onSource, onProgress }: LearningProps) {
  const saved = world.progress[node.id]
  const blocks = node.blocks.filter(block => block.type !== 'text' || block.text.trim() !== node.summary.trim())
  const lab = world.format === 'example' ? builtInLabs[node.id] : undefined
  const visualBlocks = blocks.filter(block => block.type === 'steps' || block.type === 'diagram')
  const hasLab = Boolean(lab || visualBlocks.length)
  const [selection, setSelection] = useState<number | null>(saved?.selected_option ?? null)
  const [result, setResult] = useState<{ correct: boolean; explanation?: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  async function finish(action: 'mark' | 'answer') {
    if (inFlight.current || (action === 'answer' && selection === null)) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const next = await api.progress(world.id, node.id, action, selection ?? undefined)
      onProgress(world.id, node.id, next.progress)
      if (typeof next.correct === 'boolean') setResult({ correct: next.correct, explanation: next.explanation })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
    <article className="learning-panel" aria-label="知识卡片">
      <div className="lesson-intro">
        <div className="lesson-overline"><span><Layers3 size={15} /> {region.title}</span>
          {saved?.explored && <Badge variant="secondary"><Check />{saved.mastered ? '已掌握' : '已探索'}</Badge>}
        </div>
        <h2>{node.title}</h2>
        <p>{node.summary}</p>
      </div>
      <Tabs defaultValue={hasLab ? 'lab' : 'notes'} className="lesson-tabs" aria-label="卡片内容">
        <TabsList>
          <TabsTrigger value="notes"><BookOpen />讲解</TabsTrigger>
          {hasLab && <TabsTrigger value="lab"><FlaskConical />动手实验</TabsTrigger>}
          <TabsTrigger value="quiz"><CircleHelp />{node.quiz ? '测验' : '进度'}</TabsTrigger>
        </TabsList>
        <TabsContent value="notes">
          {blocks.filter(block => block.type === 'text' || block.type === 'formula').map((block, index) => <ContentBlock key={index} block={block} />)}
        </TabsContent>
        {hasLab && <TabsContent value="lab" forceMount className="data-[state=inactive]:hidden">
          {lab && <section className="lesson-block"><div className="lab-heading"><h3>{lab}</h3><Badge variant="outline">可操作</Badge></div>
            <BuiltInLab id={node.id} />
          </section>}
          {visualBlocks.map((block, index) => <ContentBlock key={index} block={block} />)}
        </TabsContent>}
        <TabsContent value="quiz">
          {node.quiz ? (
            <section className="quiz" aria-label="知识测验">
              <h3>试着自己回答</h3>
              <p>{node.quiz.question}</p>
              <fieldset disabled={busy || saved?.mastered}>
                <legend className="sr-only">选择一个答案</legend>
                {node.quiz.options.map((option, index) => (
                  <label className={`quiz-option ${selection === index ? 'selected' : ''}`} key={option}>
                    <input type="radio" name={`quiz-${node.id}`} checked={selection === index}
                      onChange={() => { setSelection(index); setResult(null) }} />
                    <span className="quiz-letter">{String.fromCharCode(65 + index)}</span><span>{option}</span>
                  </label>
                ))}
              </fieldset>
              <div className="quiz-result" aria-live="polite">
                {result?.correct && <p className="success"><strong>回答正确，卡片已点亮。</strong> {result.explanation}</p>}
                {result?.correct === false && <p className="retry">这次还没答对。可以回到讲解或动手实验再试一次。</p>}
                {!result && saved?.mastered && <p className="success">这道题已通过，卡片已点亮。</p>}
              </div>
              {!saved?.mastered && <Button disabled={busy || selection === null} onClick={() => void finish('answer')}>{busy ? '正在判题…' : '提交答案'}</Button>}
            </section>
          ) : <div className="lesson-mark"><Button onClick={() => void finish('mark')} disabled={busy || saved?.explored}><Check /> {saved?.explored ? '已标记探索' : '标记为已探索'}</Button></div>}
          {error && <p className="inline-error" role="alert">{error}</p>}
        </TabsContent>
      </Tabs>
      <Separator />
      <div className="lesson-sources">
        <span>课件来源</span>
        {node.source_pages.map(page => <Button key={page} variant="outline" size="sm" onClick={() => onSource(page)}><FileText />{sourceLabel(world.format, page)}</Button>)}
      </div>
    </article>
  )
}
