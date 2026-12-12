import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ListTree, LocateFixed, Plus, Minus, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { createWorld, type Site } from '@/lib/world-view'
import { states } from '@/asset-lab/gems'
import type { Atlas3DEdgeInput } from '@/lib/atlas-3d-scene'
import type { Atlas3DCanvasHandle } from './Atlas3DCanvas'
import type { AtlasBiome } from '@/lib/atlas-biomes'
import type { Recipe } from '@/asset-lab/recipe'

type Props = {
  sites: Site[]
  edges: Atlas3DEdgeInput[]
  mapId: string
  depth: number
  biome: AtlasBiome
  onOpenSite: (id: string) => void
  ground?: Recipe['ground']
}
const weather = {
  C01: ['#38675e', '#16354a', '#8bb653'],
  C02: ['#558ca7', '#152850', '#c2def6'],
  C03: ['#945c80', '#332553', '#d99a9b'],
  C04: ['#915b38', '#352338', '#d99045'],
  C05: ['#773b3f', '#251b30', '#a14e41'],
  C06: ['#375b71', '#211749', '#46a993'],
  C07: ['#347e94', '#0d3455', '#7bcfc2'],
  C08: ['#544880', '#161838', '#a299d5'],
}
export default forwardRef<Atlas3DCanvasHandle, Props>(function WorldCanvas(
  { sites, edges, onOpenSite, mapId, ground },
  ref,
) {
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef(new Map<string, HTMLButtonElement>())
  const engine = useRef<ReturnType<typeof createWorld> | null>(null)
  const open = useRef(onOpenSite)
  open.current = onOpenSite
  const [fallback, setFallback] = useState(false)
  const [directory, setDirectory] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)
  const [fog, sky, tone] = ground ? weather[ground] : ['#285672', '#101932', '#789e67']
  useImperativeHandle(
    ref,
    () => ({
      ascend(done) {
        if (engine.current) engine.current.ascend(done)
        else done()
      },
    }),
    [],
  )
  useEffect(() => {
    if (!host.current || fallback) return
    try {
      engine.current = createWorld(
        host.current,
        labels.current,
        (id) => open.current(id),
        () => setFallback(true),
      )
    } catch {
      setFallback(true)
    }
    return () => {
      engine.current?.dispose()
      engine.current = null
    }
  }, [fallback])
  useEffect(() => {
    engine.current?.setWorld(mapId, sites, edges, tone)
  }, [mapId, sites, edges, tone])
  useEffect(() => {
    setFocus(null)
    setDirectory(false)
  }, [mapId])
  function select(id: string) {
    setDirectory(false)
    if (engine.current) engine.current.travel(id)
    else open.current(id)
  }
  function highlight(id: string | null) {
    setFocus(id)
    engine.current?.hover(id)
  }
  const list = (
    <Card className="terra-glass dark grid gap-1 overflow-y-auto p-2 text-white" aria-label="本层目录">
      {sites.map((s) => (
        <Button
          key={s.id}
          variant="ghost"
          className="h-auto min-h-11 justify-start whitespace-normal text-left hover:bg-white/10"
          onClick={() => select(s.id)}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">{s.title}</span>
          <span className="text-xs text-sky-100">{s.terrain ? s.percent + '%' : states[s.status]}</span>
          {s.weakCount > 0 && <Badge variant="outline">待巩固 {s.weakCount}</Badge>}
          <ChevronRight />
        </Button>
      ))}
    </Card>
  )
  return (
    <div
      className="relative isolate flex min-h-0 flex-1 overflow-hidden text-white"
      data-world={mapId}
      style={{ background: 'radial-gradient(ellipse at 50% 40%,' + fog + ' 0%, ' + sky + ' 66%,#070f1f)' }}
    >
      <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <pattern id="sky-dust" width="421" height="359" patternUnits="userSpaceOnUse">
            {Array.from({ length: 43 }, (_, i) => (
              <circle
                key={i}
                cx={(i * i * 47 + 13) % 421}
                cy={(i * 137 + 23) % 359}
                r={i % 9 ? 0.75 : 1.48}
                fill="#ffefcb"
                opacity={0.22 + (i % 5) * 0.11}
              />
            ))}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#sky-dust)" />
      </svg>
      {fallback ? (
        <div className="relative mx-auto flex min-w-0 max-w-lg flex-1 flex-col p-3 sm:pt-[33vh]">{list}</div>
      ) : (
        <>
          <div
            ref={host}
            className="absolute inset-0 cursor-grab active:cursor-grabbing"
            aria-label="知识群岛三维地图"
          />
          {sites.map((s) => (
            <Button
              key={s.id}
              hidden
              data-site={s.id}
              data-status={s.status}
              ref={(el) => {
                if (el) labels.current.set(s.id, el)
                else labels.current.delete(s.id)
              }}
              variant="ghost"
              title={s.title + ' · ' + s.countText}
              onClick={() => select(s.id)}
              onPointerEnter={() => highlight(s.id)}
              onPointerLeave={() => highlight(null)}
              onFocus={() => highlight(s.id)}
              onBlur={() => highlight(null)}
              className="absolute top-0 left-0 h-auto min-h-8 max-w-[calc(100%-12px)] flex-col gap-0.5 rounded-xl border border-sky-100/15 bg-[#081627]/85 px-2 py-1.5 text-xs text-sky-50 shadow-md backdrop-blur transition-opacity hover:bg-[#102a43] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-200 data-[status=complete]:border-emerald-300/65 data-[status=active]:border-sky-300/70"
            >
              <span className="flex w-full min-w-0 items-center justify-center gap-1.5">
                {s.next && (
                  <span className="text-amber-200" aria-label="推荐下一站">
                    ◆
                  </span>
                )}
                <span className="truncate">{s.title}</span>
                {s.weakCount > 0 && (
                  <span className="text-amber-300" aria-label={'待巩固 ' + s.weakCount}>
                    • {s.weakCount}
                  </span>
                )}
              </span>
              {focus === s.id && (
                <span className="max-w-full truncate text-[11px] text-sky-200">{s.countText}</span>
              )}
            </Button>
          ))}
          <div className="terra-glass absolute bottom-3 left-3 z-[5] flex rounded-xl p-1">
            {(
              [
                ['放大视角', Plus, () => engine.current?.zoom(1.25)],
                ['缩小视角', Minus, () => engine.current?.zoom(0.8)],
                ['复位视角', LocateFixed, () => engine.current?.reset()],
                ['本层目录', ListTree, () => setDirectory((v) => !v)],
              ] as const
            ).map(([name, Icon, run]) => (
              <Button
                variant="ghost"
                key={name}
                size="icon"
                title={name}
                aria-label={name}
                onClick={run}
                className="size-9 hover:bg-white/10 hover:text-white"
              >
                <Icon />
              </Button>
            ))}
          </div>
          {directory && (
            <div className="absolute bottom-16 left-3 z-[6] flex max-h-[55%] w-[min(90%,22rem)] flex-col">
              {list}
            </div>
          )}
        </>
      )}
    </div>
  )
})
