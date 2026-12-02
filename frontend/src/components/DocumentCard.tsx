import {
  AlertCircle, CheckCircle2, CircleHelp, FileText, FlaskConical, Layers3,
} from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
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
  isFocused?: boolean
  onSource: (page: number) => void
  onProgress: (worldId: string, nodeId: string, progress: NodeProgress) => void
}

function DocumentSection({ block }: { block: Block }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{block.title}</h2>

      {block.type === 'steps' || block.type === 'diagram' ? (
        <div className="nodrag nopan" onMouseDown={event => event.stopPropagation()}>
          <InteractiveBlock block={block} />
        </div>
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
  isFocused = false,
  onSource,
  onProgress,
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
    <Card
      className={cn(
        'nodrag w-full border-l-4 shadow-sm transition-shadow',
        tone.border,
        isFocused && 'ring-2 ring-ring/50 shadow-md'
      )}
      aria-label={node.title}
    >
      <CardHeader className="space-y-3 border-b pb-5">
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

        <CardTitle className="text-2xl font-bold tracking-tight">{node.title}</CardTitle>
        <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">{node.summary}</p>
      </CardHeader>

      <CardContent className="space-y-7 py-6">
        {blocks.map((block, index) => (
          <div key={index} className="space-y-7">
            <DocumentSection block={block} />
            {index < blocks.length - 1 && <Separator />}
          </div>
        ))}

        {labTitle && (
          <>
            {blocks.length > 0 && <Separator />}
            <section className="nodrag nopan space-y-3" onMouseDown={event => event.stopPropagation()}>
              <div className="flex items-center gap-2">
                <FlaskConical className="size-4 text-primary" />
                <h2 className="text-lg font-semibold tracking-tight">{labTitle}</h2>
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

        <section className="nodrag nopan space-y-4" onMouseDown={event => event.stopPropagation()}>
          <div className="flex items-center gap-2">
            <CircleHelp className="size-4 text-primary" />
            <h2 className="text-lg font-semibold tracking-tight">{node.quiz ? '测验' : '状态'}</h2>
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
                      <Label
                        key={option}
                        htmlFor={optionId}
                        className={cn(
                          'flex items-center gap-3 rounded-lg border bg-card px-3.5 py-3 text-sm font-normal transition-colors',
                          !(busy || saved?.mastered) && 'cursor-pointer hover:bg-accent/50',
                          isSelected && 'border-primary bg-accent/60'
                        )}
                      >
                        <RadioGroupItem id={optionId} value={String(index)} />
                        <Badge variant="outline" className="font-mono text-xs">
                          {String.fromCharCode(65 + index)}
                        </Badge>
                        <span className="flex-1 leading-snug">{option}</span>
                      </Label>
                    )
                  })}
                </RadioGroup>

                {result?.correct && (
                  <Alert className="border-primary/40 bg-accent/40">
                    <CheckCircle2 className="size-4" />
                    <AlertTitle>正确</AlertTitle>
                    {result.explanation && <AlertDescription>{result.explanation}</AlertDescription>}
                  </Alert>
                )}

                {result?.correct === false && (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" />
                    <AlertTitle>错误</AlertTitle>
                  </Alert>
                )}

                {!result && saved?.mastered && (
                  <Alert>
                    <CheckCircle2 className="size-4" />
                    <AlertTitle>已掌握</AlertTitle>
                  </Alert>
                )}

                {!saved?.mastered && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      disabled={busy || selection === null}
                      onClick={() => void finish('answer')}
                    >
                      提交
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="flex justify-end">
              <Button
                type="button"
                variant={saved?.explored ? 'secondary' : 'default'}
                disabled={busy || saved?.explored}
                onClick={() => void finish('mark')}
              >
                <CheckCircle2 className="size-4" />
                {saved?.explored ? '已完成' : '标记完成'}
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

      <CardFooter
        className="nodrag nopan flex-wrap items-center justify-between gap-2 border-t bg-muted/20 py-3.5"
        onMouseDown={event => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2">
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
