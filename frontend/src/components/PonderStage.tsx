import {
  ChevronLeft, ChevronRight, Eye, Gauge, Pause, Play, RotateCcw,
} from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { PonderItem, PonderLink, PonderScene, PonderState } from '@/lib/api'
import { cn } from '@/lib/utils'

interface PonderStageProps {
  scene: PonderScene
  active: boolean
  autoPlayToken?: number
  className?: string
}

interface StepTransition {
  seq: number
  enteredItemIds: Set<string>
  enteredLinkKeys: Set<string>
  exitingItems: PonderItem[]
  exitingLinks: Array<{ link: PonderLink; src: PonderItem; dst: PonderItem }>
}

const EMPTY_TRANSITION: StepTransition = {
  seq: 0,
  enteredItemIds: new Set(),
  enteredLinkKeys: new Set(),
  exitingItems: [],
  exitingLinks: [],
}

function linkKey(link: PonderLink): string {
  return `${link.source}->${link.target}`
}

const ITEM_STATE_CLASSES: Record<PonderState, string> = {
  default:
    'border-slate-500/75 bg-card/95 text-card-foreground shadow-xs dark:border-slate-400/70 dark:bg-zinc-800/92 dark:text-zinc-100',
  active:
    'border-sky-600 bg-sky-50/95 text-sky-950 shadow-[0_0_14px_rgba(14,165,233,0.28)] dark:border-sky-400 dark:bg-sky-950/92 dark:text-sky-100',
  accent:
    'border-amber-600 bg-amber-50/95 text-amber-950 shadow-[0_0_16px_rgba(245,158,11,0.32)] dark:border-amber-400 dark:bg-amber-950/92 dark:text-amber-100',
  done:
    'border-emerald-600 bg-emerald-50/95 text-emerald-950 shadow-[0_0_14px_rgba(16,185,129,0.28)] dark:border-emerald-400 dark:bg-emerald-950/92 dark:text-emerald-100',
  muted:
    'border-slate-400/55 bg-muted/65 text-muted-foreground opacity-65 dark:border-zinc-600/70 dark:bg-zinc-900/65 dark:text-zinc-400',
  warn:
    'border-rose-600 bg-rose-50/95 text-rose-950 shadow-[0_0_14px_rgba(244,63,94,0.3)] dark:border-rose-400 dark:bg-rose-950/92 dark:text-rose-100',
}

const LINK_STROKE: Record<PonderState, string> = {
  default: 'var(--ponder-default)',
  active: 'var(--ponder-active)',
  accent: 'var(--ponder-accent)',
  done: 'var(--ponder-done)',
  muted: 'var(--ponder-muted)',
  warn: 'var(--ponder-warn)',
}

function renderLinkGeometry(
  link: PonderLink,
  src: PonderItem,
  dst: PonderItem,
  markerId: string,
  key: string,
  className?: string,
) {
  const dx = dst.x - src.x
  const dy = dst.y - src.y
  const dist = Math.hypot(dx, dy) || 1
  const padSrc = 5.5
  const padDst = link.directed === false ? 5.5 : 7.5
  const x1 = src.x + (dx / dist) * padSrc
  const y1 = src.y + (dy / dist) * padSrc
  const x2 = dst.x - (dx / dist) * padDst
  const y2 = dst.y - (dy / dist) * padDst
  const stroke = LINK_STROKE[link.state] ?? LINK_STROKE.default

  return (
    <g key={key} className={className}>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={stroke}
        strokeWidth="1.05"
        strokeDasharray={link.dashed ? '2.2 1.8' : undefined}
        strokeOpacity={link.state === 'muted' ? 0.45 : 0.92}
        markerEnd={link.directed === false ? undefined : `url(#p-arrow-${markerId}-${link.state})`}
      />
      {link.label && (
        <text
          x={(x1 + x2) / 2}
          y={(y1 + y2) / 2 - 2.4}
          textAnchor="middle"
          fontSize="3.5"
          fill={stroke}
          fontWeight="700"
        >
          {link.label}
        </text>
      )}
    </g>
  )
}

export function PonderStage({ scene, active, autoPlayToken = 0, className }: PonderStageProps) {
  const markerId = useId().replace(/:/g, '')
  const steps = scene.steps
  const [stepIndex, setStepIndex] = useState(0)
  const [transition, setTransition] = useState<StepTransition>(EMPTY_TRANSITION)
  const [playing, setPlaying] = useState(false)
  const [finished, setFinished] = useState(false)
  const [slowMode, setSlowMode] = useState(false)
  const [identifyMode, setIdentifyMode] = useState(false)
  const [inspectedItem, setInspectedItem] = useState<PonderItem | null>(null)
  const [loopGlow, setLoopGlow] = useState(false)
  const [progress, setProgress] = useState(0)

  const glowTimer = useRef<number | undefined>(undefined)
  const exitTimer = useRef<number | undefined>(undefined)
  const prevStepRef = useRef<{ scene: PonderScene; index: number }>({ scene, index: 0 })
  const seqRef = useRef(0)
  const consumedAutoPlayRef = useRef(0)

  useEffect(() => {
    window.clearTimeout(exitTimer.current)
    prevStepRef.current = { scene, index: 0 }
    setStepIndex(0)
    setTransition(EMPTY_TRANSITION)
    setProgress(0)
    setIdentifyMode(false)
    setInspectedItem(null)
    setPlaying(false)
    setFinished(false)
  }, [scene])

  useEffect(() => {
    if (!active || !autoPlayToken || autoPlayToken === consumedAutoPlayRef.current || steps.length <= 1) {
      return
    }
    consumedAutoPlayRef.current = autoPlayToken
    setIdentifyMode(false)
    setInspectedItem(null)
    setFinished(false)
    setStepIndex(0)
    setProgress(0)
    setPlaying(true)
  }, [active, autoPlayToken, steps.length])

  useEffect(() => () => {
    window.clearTimeout(glowTimer.current)
    window.clearTimeout(exitTimer.current)
  }, [])

  const safeIndex = Math.min(stepIndex, Math.max(0, steps.length - 1))

  // Compute per-element diff on step change: shared items stay solid & glide, only entering/exiting items fade.
  useEffect(() => {
    const prev = prevStepRef.current
    if (prev.scene !== scene || prev.index === safeIndex) {
      prevStepRef.current = { scene, index: safeIndex }
      return
    }
    const prevStep = steps[prev.index]
    const nextStep = steps[safeIndex]
    prevStepRef.current = { scene, index: safeIndex }
    if (!prevStep || !nextStep) return

    window.clearTimeout(exitTimer.current)
    const prevItemIds = new Set(prevStep.items.map(item => item.id))
    const nextItemIds = new Set(nextStep.items.map(item => item.id))
    const prevLinkKeys = new Set(prevStep.links.map(linkKey))
    const nextLinkKeys = new Set(nextStep.links.map(linkKey))
    const prevItemMap = new Map(prevStep.items.map(item => [item.id, item] as const))

    const enteredItemIds = new Set(
      nextStep.items.filter(item => !prevItemIds.has(item.id)).map(item => item.id),
    )
    const enteredLinkKeys = new Set(
      nextStep.links.filter(link => !prevLinkKeys.has(linkKey(link))).map(linkKey),
    )
    const exitingItems = prevStep.items.filter(item => !nextItemIds.has(item.id))
    const exitingLinks = prevStep.links
      .filter(link => !nextLinkKeys.has(linkKey(link)))
      .map(link => {
        const src = prevItemMap.get(link.source)
        const dst = prevItemMap.get(link.target)
        return src && dst ? { link, src, dst } : null
      })
      .filter((entry): entry is { link: PonderLink; src: PonderItem; dst: PonderItem } => entry !== null)

    const seq = ++seqRef.current
    setTransition({ seq, enteredItemIds, enteredLinkKeys, exitingItems, exitingLinks })

    exitTimer.current = window.setTimeout(() => {
      setTransition(current => (current.seq === seq ? EMPTY_TRANSITION : current))
    }, 240)
  }, [scene, steps, safeIndex])

  const currentStep = steps[safeIndex]
  const baseDuration = currentStep?.duration_ms ?? 2400
  const effectiveDuration = Math.round(baseDuration * (slowMode ? 1.75 : 1))
  const shouldTick = active && playing && !identifyMode && steps.length > 1

  // Lightweight interval progress ticker (only runs when user explicitly plays the active stage).
  useEffect(() => {
    if (!shouldTick) return
    const startedAt = performance.now()
    setProgress(0)
    const tick = window.setInterval(() => {
      const elapsed = performance.now() - startedAt
      const frac = Math.min(1, elapsed / effectiveDuration)
      setProgress(frac)
      if (frac >= 1) {
        window.clearInterval(tick)
        if (safeIndex + 1 >= steps.length) {
          setPlaying(false)
          setFinished(true)
          setLoopGlow(true)
          window.clearTimeout(glowTimer.current)
          glowTimer.current = window.setTimeout(() => setLoopGlow(false), 900)
        } else {
          setStepIndex(safeIndex + 1)
        }
      }
    }, 60)
    return () => window.clearInterval(tick)
  }, [shouldTick, safeIndex, effectiveDuration, steps.length])

  const togglePlay = useCallback(() => {
    const wasIdentifying = identifyMode
    setIdentifyMode(false)
    if (playing && !wasIdentifying) {
      setPlaying(false)
      return
    }
    if (finished) {
      setFinished(false)
      setStepIndex(0)
      setProgress(0)
    }
    setPlaying(true)
  }, [identifyMode, playing, finished])

  // Ponder keyboard shortcuts (only while this node is focused & not typing in an input).
  useEffect(() => {
    if (!active) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return

      const key = event.key.toLowerCase()
      if (key === ' ') {
        event.preventDefault()
        togglePlay()
      } else if (key === 's') {
        event.preventDefault()
        setIdentifyMode(false)
        setFinished(false)
        setStepIndex(0)
        setProgress(0)
        setPlaying(true)
      } else if (key === 'a') {
        event.preventDefault()
        setFinished(false)
        setStepIndex(prev => Math.max(0, prev - 1))
        setProgress(0)
      } else if (key === 'd') {
        event.preventDefault()
        setFinished(false)
        setStepIndex(prev => Math.min(steps.length - 1, prev + 1))
        setProgress(0)
      } else if (key === 'q') {
        event.preventDefault()
        setIdentifyMode(prev => {
          const next = !prev
          if (!next) setInspectedItem(null)
          return next
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, steps.length, togglePlay])

  const itemMap = useMemo(
    () => new Map((currentStep?.items ?? []).map(item => [item.id, item] as const)),
    [currentStep],
  )

  const pointedItem = currentStep?.point_at ? itemMap.get(currentStep.point_at) ?? null : null
  const calloutAtTop = !pointedItem || pointedItem.y >= 46

  if (!currentStep) return null

  return (
    <div
      onClick={event => {
        if (active) event.stopPropagation()
      }}
      className={cn(
        'nodrag terra-ponder-stage flex flex-col overflow-hidden rounded-xl border border-foreground/15 bg-transparent text-foreground',
        !active && 'pointer-events-none',
        loopGlow && 'terra-ponder-complete',
        className,
      )}
    >
      {/* Transparent chapter header */}
      <div className="flex items-center justify-between gap-2 border-b border-dashed border-foreground/15 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Badge variant="secondary" className="h-5 shrink-0 px-1.5 text-[10px] font-semibold">
            思索
          </Badge>
          <span className="truncate text-xs font-semibold text-foreground">{scene.title}</span>
        </div>
        <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
          {safeIndex + 1}/{steps.length} · {currentStep.title}
        </span>
      </div>

      {/* Transparent 2.5D floating baseplate stage */}
      <div className="relative h-[244px] w-full overflow-hidden bg-transparent">
        {/* Subtle translucent perspective schematic baseplate */}
        <div className="terra-ponder-baseplate pointer-events-none" aria-hidden="true" />

        {/* Links SVG layer */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            {(['default', 'active', 'accent', 'done', 'muted', 'warn'] as PonderState[]).map(st => (
              <marker
                key={st}
                id={`p-arrow-${markerId}-${st}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="4.5"
                markerHeight="4.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={LINK_STROKE[st]} />
              </marker>
            ))}
          </defs>

          {/* Exiting links gently fade out */}
          {transition.exitingLinks.map(({ link, src, dst }, idx) =>
            renderLinkGeometry(
              link,
              src,
              dst,
              markerId,
              `exit-${transition.seq}-${linkKey(link)}-${idx}`,
              'terra-ponder-fade-out',
            ),
          )}

          {/* Current links: shared links stay solid, only newly added links fade in */}
          {currentStep.links.map((link: PonderLink, idx: number) => {
            const src = itemMap.get(link.source)
            const dst = itemMap.get(link.target)
            if (!src || !dst) return null
            const key = linkKey(link)
            const isEntering = transition.enteredLinkKeys.has(key)
            return renderLinkGeometry(
              link,
              src,
              dst,
              markerId,
              `${key}-${idx}`,
              isEntering ? 'terra-ponder-fade-in' : undefined,
            )
          })}

          {/* Spatial callout leader line pointing at active element */}
          {!identifyMode && pointedItem && (
            <g key={`ptr-${safeIndex}`} className="terra-ponder-fade-in">
              <line
                x1={Math.max(18, Math.min(82, pointedItem.x))}
                y1={calloutAtTop ? 19 : 81}
                x2={pointedItem.x}
                y2={pointedItem.y + (calloutAtTop ? -7 : 7)}
                stroke="var(--ponder-active)"
                strokeWidth="0.7"
                strokeDasharray="1.8 1.5"
                strokeOpacity="0.88"
              />
              <circle
                cx={pointedItem.x}
                cy={pointedItem.y}
                r="6.8"
                fill="none"
                stroke="var(--ponder-active)"
                strokeWidth="0.6"
                strokeOpacity="0.55"
                className="terra-ponder-ping"
              />
            </g>
          )}
        </svg>

        {/* Exiting items briefly fade out in place without affecting persistent elements */}
        {transition.exitingItems.map(item => {
          const isBar = item.shape === 'bar'
          const isCircle = item.shape === 'circle'
          const isPill = item.shape === 'pill'
          return (
            <div
              key={`exit-${transition.seq}-${item.id}`}
              aria-hidden="true"
              style={{
                left: `${item.x}%`,
                top: `${item.y}%`,
                width: item.w ? `${item.w}%` : undefined,
                height: isBar ? `${item.h ?? 36}%` : undefined,
              }}
              className={cn(
                'terra-ponder-fade-out pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center border font-mono text-xs font-bold select-none',
                isCircle
                  ? 'size-10 rounded-full border-2'
                  : isPill
                    ? 'rounded-full border px-2.5 py-1 text-[11px]'
                    : isBar
                      ? 'min-w-[34px] justify-end rounded-t-md border-2 border-b-[3px] pb-1'
                      : 'min-w-[40px] rounded-md border-2 border-b-[4px] px-2 py-1.5',
                ITEM_STATE_CLASSES[item.state],
              )}
            >
              <span className="leading-none">{item.label}</span>
            </div>
          )
        })}

        {/* Current items: persistent items smoothly translate with zero fade, only newly added items fade in */}
        {currentStep.items.map(item => {
          const isBar = item.shape === 'bar'
          const isCircle = item.shape === 'circle'
          const isPill = item.shape === 'pill'
          const isPointed = !identifyMode && currentStep.point_at === item.id
          const isInspected = identifyMode && inspectedItem?.id === item.id
          const isEntering = transition.enteredItemIds.has(item.id)

          return (
            <div
              key={item.id}
              onPointerEnter={() => {
                if (identifyMode) setInspectedItem(item)
              }}
              onPointerLeave={() => {
                if (identifyMode) setInspectedItem(prev => (prev?.id === item.id ? null : prev))
              }}
              style={{
                left: `${item.x}%`,
                top: `${item.y}%`,
                width: item.w ? `${item.w}%` : undefined,
                height: isBar ? `${item.h ?? 36}%` : undefined,
              }}
              className={cn(
                'terra-ponder-item absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center border font-mono text-xs font-bold select-none',
                'transition-[left,top,height,background-color,border-color,opacity,transform] duration-500 ease-out',
                isCircle
                  ? 'size-10 rounded-full border-2'
                  : isPill
                    ? 'rounded-full border px-2.5 py-1 text-[11px]'
                    : isBar
                      ? 'min-w-[34px] justify-end rounded-t-md border-2 border-b-[3px] pb-1'
                      : 'min-w-[40px] rounded-md border-2 border-b-[4px] px-2 py-1.5',
                ITEM_STATE_CLASSES[item.state],
                isEntering && 'terra-ponder-fade-in',
                isPointed && 'scale-105 ring-2 ring-sky-500/70',
                identifyMode && 'cursor-help hover:scale-110 hover:ring-2 hover:ring-amber-500',
                isInspected && 'scale-110 ring-2 ring-amber-500',
              )}
            >
              <span className="leading-none">{item.label}</span>
              {item.sublabel && (
                <span className="pointer-events-none absolute top-full mt-1 whitespace-nowrap font-sans text-[10px] font-semibold text-foreground/80">
                  {item.sublabel}
                </span>
              )}
            </div>
          )
        })}

        {/* Spatial callout box (.showText) */}
        {!identifyMode && (
          <div
            key={`callout-${safeIndex}`}
            className={cn(
              'terra-ponder-fade-in pointer-events-none absolute inset-x-3 z-10 flex justify-center',
              calloutAtTop ? 'top-2.5' : 'bottom-2.5',
            )}
          >
            <div className="max-w-[94%] rounded-md border border-sky-500/45 border-l-[3px] border-l-sky-500 bg-card/95 px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-card-foreground shadow-sm dark:border-sky-400/50 dark:border-l-sky-400">
              {currentStep.callout}
            </div>
          </div>
        )}

        {/* Identify mode banner / hover tooltip (Q) */}
        {identifyMode && (
          <div className="pointer-events-none absolute inset-x-3 top-2.5 z-10 flex justify-center">
            <div className="max-w-[94%] rounded-md border border-amber-500/60 bg-amber-50/95 px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-amber-950 shadow-sm dark:bg-amber-950/95 dark:text-amber-100">
              {inspectedItem
                ? `${inspectedItem.label}${inspectedItem.role ? `：${inspectedItem.role}` : '（当前舞台元素）'}`
                : '识别模式（Q）：悬停舞台任意元素查看它的角色说明'}
            </div>
          </div>
        )}
      </div>

      {/* Thicker segmented keyframe timeline & transparent controls */}
      <div className="space-y-2 border-t border-dashed border-foreground/15 px-3 py-2">
        <div className="flex items-center gap-1.5 py-0.5" role="tablist" aria-label="思索关键帧进度条">
          {steps.map((step, idx) => {
            const isCurrent = idx === safeIndex
            const isPast = idx < safeIndex
            const fillPercent = isPast
              ? 100
              : isCurrent
                ? Math.round((shouldTick ? progress : 1) * 100)
                : 0
            return (
              <button
                key={`${step.title}-${idx}`}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                title={`跳至第 ${idx + 1} 步：${step.title}`}
                aria-label={`跳至第 ${idx + 1} 步：${step.title}`}
                onClick={() => {
                  setFinished(false)
                  setStepIndex(idx)
                  setProgress(0)
                }}
                className={cn(
                  'group relative h-3.5 flex-1 cursor-pointer overflow-hidden rounded-full border border-foreground/15 bg-foreground/10 transition-all hover:border-primary/60 hover:bg-foreground/15',
                  isCurrent && 'ring-2 ring-sky-500/50',
                )}
              >
                <span
                  className={cn(
                    'block h-full rounded-full transition-[width] duration-75',
                    isCurrent ? 'bg-sky-500 dark:bg-sky-400' : 'bg-emerald-500/80 dark:bg-emerald-400/80',
                  )}
                  style={{ width: `${fillPercent}%` }}
                />
              </button>
            )
          })}
        </div>

        {/* Playback controls */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={playing && !identifyMode ? 'secondary' : 'outline'}
              size="icon-sm"
              className="size-7"
              aria-label={playing && !identifyMode ? '暂停 (Space)' : '播放 (Space)'}
              title={playing && !identifyMode ? '暂停 (Space)' : '播放 (Space)'}
              onClick={togglePlay}
            >
              {playing && !identifyMode ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7"
              aria-label="重播 (S)"
              title="重播 (S)"
              onClick={() => {
                setIdentifyMode(false)
                setFinished(false)
                setStepIndex(0)
                setProgress(0)
                setPlaying(true)
              }}
            >
              <RotateCcw className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={safeIndex <= 0}
              className="size-7"
              aria-label="上一步 (A)"
              title="上一步 (A)"
              onClick={() => {
                setFinished(false)
                setStepIndex(prev => Math.max(0, prev - 1))
                setProgress(0)
              }}
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={safeIndex >= steps.length - 1}
              className="size-7"
              aria-label="下一步 (D)"
              title="下一步 (D)"
              onClick={() => {
                setFinished(false)
                setStepIndex(prev => Math.min(steps.length - 1, prev + 1))
                setProgress(0)
              }}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={slowMode ? 'secondary' : 'ghost'}
              size="sm"
              className="h-6 gap-1 px-2 text-[10.5px]"
              title="舒适慢速播放"
              onClick={() => setSlowMode(v => !v)}
            >
              <Gauge className="size-3" />
              慢速
            </Button>
            <Button
              type="button"
              variant={identifyMode ? 'secondary' : 'ghost'}
              size="sm"
              className="h-6 gap-1 px-2 text-[10.5px]"
              title="识别舞台元素 (Q)"
              onClick={() => {
                setIdentifyMode(prev => {
                  const next = !prev
                  if (!next) setInspectedItem(null)
                  return next
                })
              }}
            >
              <Eye className="size-3" />
              识别 Q
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
