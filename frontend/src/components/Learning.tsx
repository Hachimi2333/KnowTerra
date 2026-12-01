import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, CircleHelp, FileText, X } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { api, errorText, sourceLabel, type Block, type KnowledgeNode, type NodeProgress, type Region, type World } from '@/lib/api'
import { Button } from './ui'

const Formula = lazy(() => import('./Formula'))

function StepDemo({ block }: { block: Extract<Block, { type: 'steps' }> }) {
  const [step, setStep] = useState(0)
  return (
    <div className="step-demo">
      <div className="step-bar" aria-label="演示步骤">
        {block.steps.map((item, index) => (
          <button type="button" key={index} className={step === index ? 'current' : ''} aria-current={step === index ? 'step' : undefined}
            aria-label={`${item.title}，第 ${index + 1} 步`} onClick={() => setStep(index)}>{index + 1}</button>
        ))}
      </div>
      <div className="step-content" aria-live="polite"><strong>{block.steps[step].title}</strong><p>{block.steps[step].text}</p></div>
      <div className="step-actions">
        <Button size="sm" variant="ghost" onClick={() => setStep(step - 1)} disabled={step === 0}><ChevronLeft /> 上一步</Button>
        <Button size="sm" variant="outline" onClick={() => setStep(step + 1)} disabled={step === block.steps.length - 1}>下一步 <ChevronRight /></Button>
      </div>
    </div>
  )
}

function ContentBlock({ block }: { block: Block }) {
  return (
    <section className="lesson-block">
      <h3>{block.title}</h3>
      {block.type === 'steps' ? <StepDemo block={block} /> : (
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
  onClose: () => void
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
}

export function Learning({ world, region, node, onClose, onSource, onProgress }: LearningProps) {
  const saved = world.progress[node.id]
  const blocks = node.blocks.filter(block => block.type !== 'text' || block.text.trim() !== node.summary.trim())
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
    <aside className="learning-panel" aria-label="知识卡片">
      <div className="lesson-top">
        <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft /> 返回地图</Button>
        <Button variant="ghost" size="icon" aria-label="关闭知识卡片" onClick={onClose}><X /></Button>
      </div>
      <div className="lesson-scroll">
        <div className="lesson-overline"><BookOpen size={15} /> {region.title}</div>
        <div className="lesson-title"><h2>{node.title}</h2>{saved?.explored && <span><Check size={14} />{saved.mastered ? '已掌握' : '已探索'}</span>}</div>
        <p className="lesson-summary">{node.summary}</p>
        {blocks.map((block, index) => <ContentBlock key={index} block={block} />)}
        {node.quiz ? (
          <section className="quiz" aria-label="知识测验">
            <h3><CircleHelp size={18} /> 知识测验</h3>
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
              {result?.correct && <p className="success"><strong>回答正确，节点已点亮。</strong> {result.explanation}</p>}
              {result?.correct === false && <p className="retry">这次还没答对。回想卡片里的知识，再试一次。</p>}
              {!result && saved?.mastered && <p className="success">这道题已通过，节点已点亮。</p>}
            </div>
            {!saved?.mastered && <Button disabled={busy || selection === null} onClick={() => void finish('answer')}>{busy ? '正在判题…' : '提交答案'}</Button>}
          </section>
        ) : (
          <div className="lesson-mark"><Button onClick={() => void finish('mark')} disabled={busy || saved?.explored}><Check /> {saved?.explored ? '已标记探索' : '标记为已探索'}</Button></div>
        )}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="lesson-sources">
          <span>课件来源</span>
          {node.source_pages.map(page => <Button key={page} variant="outline" size="sm" onClick={() => onSource(page)}><FileText />{sourceLabel(world.format, page)}</Button>)}
        </div>
      </div>
    </aside>
  )
}
