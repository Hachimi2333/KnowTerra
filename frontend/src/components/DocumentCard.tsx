import {
  AlertCircle, BookOpen, CheckCircle2, CircleHelp, FileText, FlaskConical, Layers3, Sparkles,
} from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { api, errorText, sourceLabel, type Block, type KnowledgeNode, type NodeProgress, type Region, type World } from '@/lib/api'
import { regionTone } from '@/lib/region-colors'
import { cn } from '@/lib/utils'
import { InteractiveBlock } from './InteractiveBlocks'
import { BuiltInLab, builtInLabs } from './labs/BuiltInLab'

const Formula = lazy(() => import('./Formula'))

interface DocumentCardProps {
  world: World
  region: Region
  regionIndex: number
  node: KnowledgeNode
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
  onAskTutor?: () => void
}

function DocumentSection({ block, index }: { block: Block; index: number }) {
  return (
    <section id={`doc-section-${index}`} className="scroll-mt-6 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{block.title}</h2>
        {(block.type === 'steps' || block.type === 'diagram') && (
          <Badge variant="outline" className="text-[11px]">
            {block.type === 'steps' || block.layout === 'flow' ? '交互流程' : '结构对比'}
          </Badge>
        )}
      </div>

      {block.type === 'steps' || block.type === 'diagram' ? (
        <InteractiveBlock block={block} />
      ) : (
        <div className="space-y-3">
          {block.type === 'formula' && (
            <Card className="bg-muted/30 py-4 shadow-none">
              <CardContent className="overflow-x-auto px-5 text-center">
                <Suspense fallback={<code className="font-mono text-sm">{block.latex}</code>}>
                  <Formula latex={block.latex} />
                </Suspense>
              </CardContent>
            </Card>
          )}
          <p className="whitespace-pre-line text-[15px] leading-7 text-foreground/90">{block.text}</p>
        </div>
      )}
    </section>
  )
}

export function DocumentCard({
  world,
  region,
  regionIndex,
  node,
  onSource,
  onProgress,
  onAskTutor,
}: DocumentCardProps) {
  const saved = world.progress[node.id]
  const tone = regionTone(regionIndex)
  const blocks = node.blocks.filter(block => block.type !== 'text' || block.text.trim() !== node.summary.trim())
  const labTitle = world.format === 'example' ? builtInLabs[node.id] : undefined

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
      if (typeof next.correct === 'boolean') {
        setResult({ correct: next.correct, explanation: next.explanation })
      }
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
    <Card className={cn('mx-auto w-full max-w-4xl border-l-4 shadow-sm', tone.border)} aria-label="知识文档卡片">
      {/* Document Header */}
      <CardHeader className="space-y-4 border-b pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className={cn('gap-1.5 font-medium', tone.badge)}>
              <Layers3 className="size-3" />
              {region.title}
            </Badge>
            {saved?.explored && (
              <Badge variant={saved.mastered ? 'default' : 'outline'} className="gap-1">
                <CheckCircle2 className="size-3" />
                {saved.mastered ? '已掌握' : '已探索'}
              </Badge>
            )}
          </div>
          {onAskTutor && (
            <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={onAskTutor}>
              <Sparkles className="size-3.5" />
              向 AI 导师提问
            </Button>
          )}
        </div>

        <div className="space-y-3">
          <CardTitle className="text-2xl font-bold tracking-tight sm:text-3xl">{node.title}</CardTitle>
          <Alert className="border-l-2 border-l-primary bg-muted/40">
            <BookOpen className="size-4" />
            <AlertTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              核心导读
            </AlertTitle>
            <AlertDescription className="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground">
              {node.summary}
            </AlertDescription>
          </Alert>
        </div>

        {/* Document Outline Pills */}
        {(blocks.length > 0 || labTitle || node.quiz) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="mr-1 text-xs text-muted-foreground">文档大纲:</span>
            {blocks.map((block, index) => (
              <Button
                key={index}
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => document.getElementById(`doc-section-${index}`)?.scrollIntoView({ behavior: 'smooth' })}
              >
                {block.title}
              </Button>
            ))}
            {labTitle && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => document.getElementById('doc-section-lab')?.scrollIntoView({ behavior: 'smooth' })}
              >
                <FlaskConical className="size-3" />
                {labTitle}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => document.getElementById('doc-section-quiz')?.scrollIntoView({ behavior: 'smooth' })}
            >
              <CircleHelp className="size-3" />
              {node.quiz ? '随堂测验' : '完成标记'}
            </Button>
          </div>
        )}
      </CardHeader>

      {/* Word-like Continuous Document Body */}
      <CardContent className="space-y-8 py-6">
        {blocks.map((block, index) => (
          <div key={index} className="space-y-8">
            <DocumentSection block={block} index={index} />
            {index < blocks.length - 1 && <Separator />}
          </div>
        ))}

        {/* Embedded Interactive Visualization Lab */}
        {labTitle && (
          <>
            {blocks.length > 0 && <Separator />}
            <section id="doc-section-lab" className="scroll-mt-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FlaskConical className="size-4 text-primary" />
                  <h2 className="text-lg font-semibold tracking-tight">{labTitle}</h2>
                </div>
                <Badge variant="secondary">交互实验</Badge>
              </div>
              <Card className="bg-muted/20 py-4 shadow-none">
                <CardContent className="px-4 sm:px-5">
                  <BuiltInLab id={node.id} />
                </CardContent>
              </Card>
            </section>
          </>
        )}

        <Separator />

        {/* Inline Quiz / Progress Check */}
        <section id="doc-section-quiz" className="scroll-mt-6 space-y-4">
          <div className="flex items-center gap-2">
            <CircleHelp className="size-4 text-primary" />
            <h2 className="text-lg font-semibold tracking-tight">
              {node.quiz ? '随堂自测' : '学习确认'}
            </h2>
          </div>

          {node.quiz ? (
            <Card className="bg-muted/20 py-4 shadow-none">
              <CardHeader className="pb-3">
                <CardDescription className="text-sm font-medium leading-relaxed text-foreground">
                  {node.quiz.question}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <RadioGroup
                  value={selection !== null ? String(selection) : ''}
                  onValueChange={val => {
                    if (busy || saved?.mastered) return
                    setSelection(Number(val))
                    setResult(null)
                  }}
                  disabled={busy || saved?.mastered}
                  className="gap-2.5"
                >
                  {node.quiz.options.map((option, index) => {
                    const optionId = `quiz-${node.id}-${index}`
                    const isSelected = selection === index
                    return (
                      <label
                        key={option}
                        htmlFor={optionId}
                        className={cn(
                          'flex items-center gap-3 rounded-lg border bg-card px-3.5 py-3 text-sm transition-colors',
                          !(busy || saved?.mastered) && 'cursor-pointer hover:bg-accent/50',
                          isSelected && 'border-primary bg-accent/60'
                        )}
                      >
                        <RadioGroupItem id={optionId} value={String(index)} />
                        <Badge variant="outline" className="font-mono text-xs">
                          {String.fromCharCode(65 + index)}
                        </Badge>
                        <span className="flex-1 leading-snug">{option}</span>
                      </label>
                    )
                  })}
                </RadioGroup>

                {result?.correct && (
                  <Alert className="border-primary/40 bg-accent/40">
                    <CheckCircle2 className="size-4" />
                    <AlertTitle>回答正确，卡片已点亮</AlertTitle>
                    {result.explanation && <AlertDescription>{result.explanation}</AlertDescription>}
                  </Alert>
                )}

                {result?.correct === false && (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" />
                    <AlertTitle>暂未答对</AlertTitle>
                    <AlertDescription>可以结合上方的讲解和交互可视化再试一次。</AlertDescription>
                  </Alert>
                )}

                {!result && saved?.mastered && (
                  <Alert>
                    <CheckCircle2 className="size-4" />
                    <AlertTitle>这道测验已通过</AlertTitle>
                    <AlertDescription>该知识卡片已标记为掌握。</AlertDescription>
                  </Alert>
                )}

                {!saved?.mastered && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      disabled={busy || selection === null}
                      onClick={() => void finish('answer')}
                    >
                      {busy ? '正在判题…' : '提交答案'}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-4">
              <p className="text-sm text-muted-foreground">
                阅读完本卡片内容并完成交互演示后，可标记为已探索以记录进度。
              </p>
              <Button
                type="button"
                variant={saved?.explored ? 'secondary' : 'default'}
                disabled={busy || saved?.explored}
                onClick={() => void finish('mark')}
              >
                <CheckCircle2 className="size-4" />
                {saved?.explored ? '已标记探索' : '标记为已探索'}
              </Button>
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </section>
      </CardContent>

      {/* Document Footer: Source Pages */}
      <CardFooter className="flex-wrap items-center justify-between gap-3 border-t bg-muted/20 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">课件出处</span>
          {node.source_pages.map(page => (
            <Button
              key={page}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              onClick={() => onSource(page)}
            >
              <FileText className="size-3.5" />
              {sourceLabel(world.format, page)}
            </Button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">{world.filename}</span>
      </CardFooter>
    </Card>
  )
}
