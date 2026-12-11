import { LocateFixed, Minus, Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { atlasBiomes, type AtlasBiome } from '@/lib/atlas-biomes'
import {
  Atlas3DEngine,
  type Atlas3DEdgeInput,
  type Atlas3DSiteInput,
  type ProjectedLabel,
} from '@/lib/atlas-3d-scene'

interface Atlas3DCanvasProps {
  mapId: string
  biome: AtlasBiome
  sites: Atlas3DSiteInput[]
  edges: Atlas3DEdgeInput[]
  onOpenSite: (id: string) => void
}

export function Atlas3DCanvas({ mapId, biome, sites, edges, onOpenSite }: Atlas3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Atlas3DEngine | null>(null)
  const labelEls = useRef(new Map<string, HTMLDivElement>())
  const onOpenRef = useRef(onOpenSite)
  const sitesRef = useRef(sites)
  const lastMapIdRef = useRef<string | null>(null)

  onOpenRef.current = onOpenSite
  sitesRef.current = sites

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const handleSelect = (id: string) => {
      const site = sitesRef.current.find(s => s.id === id)
      if (!site) return
      if (site.terrain && engineRef.current) {
        engineRef.current.diveToSite(id, () => onOpenRef.current(id))
      } else {
        onOpenRef.current(id)
      }
    }

    const handleProject = (labels: ProjectedLabel[]) => {
      for (const item of labels) {
        const el = labelEls.current.get(item.id)
        if (!el) continue
        if (!item.visible) {
          el.style.opacity = '0'
          continue
        }
        el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -25%)`
        el.style.opacity = item.spotlight === 'dimmed' ? '0.42' : '1'
        el.dataset.spotlight = item.spotlight ?? ''
      }
    }

    const engine = new Atlas3DEngine(host, handleSelect, handleProject)
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const resetCamera = lastMapIdRef.current !== mapId
    lastMapIdRef.current = mapId
    engine.setWorld(biome, sites, edges, resetCamera)
  }, [mapId, biome, sites, edges])

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden select-none">
      <div
        ref={hostRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        role="application"
        aria-label="知洲 3D 探索大世界"
      />

      {/* Projected 2D crisp nameplates over 3D continents & waypoint crystals */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {sites.map(site => {
          const b = atlasBiomes[site.biome]
          const Icon = b.Icon
          const isComplete = site.status === 'complete'
          return (
            <div
              key={site.id}
              ref={el => {
                if (el) labelEls.current.set(site.id, el)
                else labelEls.current.delete(site.id)
              }}
              className="terra-3d-label pointer-events-none absolute top-0 left-0 will-change-transform"
              data-terrain={site.terrain ? 'true' : undefined}
              data-status={site.status}
              style={{ opacity: 0 }}
            >
              <button
                type="button"
                onClick={() => {
                  if (site.terrain && engineRef.current) {
                    engineRef.current.diveToSite(site.id, () => onOpenRef.current(site.id))
                  } else {
                    onOpenRef.current(site.id)
                  }
                }}
                className="terra-3d-plate pointer-events-auto flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-sky-200/18 bg-slate-950/76 px-3 py-1.5 text-center shadow-lg backdrop-blur-md transition-colors hover:border-sky-300/60"
              >
                {site.terrain && (
                  <span className="flex items-center gap-1 text-[10px] font-semibold tracking-wide" style={{ color: b.coast }}>
                    <Icon className="size-3" aria-hidden="true" />
                    {b.title}
                  </span>
                )}
                <span className="max-w-[11rem] text-[13px] leading-tight font-semibold text-slate-50 drop-shadow-sm">
                  {site.title}
                </span>
                {site.terrain && (
                  <div className="h-1 w-20 overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(site.percent > 0 ? 6 : 0, site.percent)}%`,
                        backgroundColor: isComplete ? '#34d399' : b.glow,
                      }}
                    />
                  </div>
                )}
                <span className="text-[10.5px] leading-tight text-slate-300/90">{site.countText}</span>
                {(site.next || site.weakCount > 0 || site.guide) && (
                  <div className="mt-0.5 flex flex-wrap justify-center gap-1">
                    {site.next && (
                      <span className="rounded-full border border-sky-300/40 bg-sky-500/20 px-1.5 py-0.5 text-[9.5px] font-medium text-sky-100">
                        推荐下一站
                      </span>
                    )}
                    {site.guide && (
                      <span className="rounded-full border border-indigo-300/35 bg-indigo-500/20 px-1.5 py-0.5 text-[9.5px] text-indigo-100">
                        {site.guide}
                      </span>
                    )}
                    {site.weakCount > 0 && (
                      <span className="rounded-full border border-amber-400/45 bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-100">
                        待巩固 · {site.weakCount}
                      </span>
                    )}
                  </div>
                )}
              </button>
            </div>
          )
        })}
      </div>

      {/* Bottom-left 3D Camera Controls */}
      <div className="terra-glass absolute bottom-4 left-4 z-10 flex items-center gap-1 rounded-xl p-1 text-slate-100">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7 text-sky-100 hover:bg-sky-400/15 hover:text-white"
          aria-label="放大视角"
          title="放大视角"
          onClick={() => engineRef.current?.zoomBy(-3.5)}
        >
          <Plus className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7 text-sky-100 hover:bg-sky-400/15 hover:text-white"
          aria-label="缩小视角"
          title="缩小视角"
          onClick={() => engineRef.current?.zoomBy(3.5)}
        >
          <Minus className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7 text-sky-100 hover:bg-sky-400/15 hover:text-white"
          aria-label="复位视角"
          title="复位视角"
          onClick={() => engineRef.current?.resetView()}
        >
          <LocateFixed className="size-3.5" />
        </Button>
      </div>

      {/* Bottom-right subtle 3D control hint */}
      <div className="pointer-events-none absolute right-4 bottom-4 z-10 hidden rounded-full border border-sky-200/15 bg-slate-950/65 px-3 py-1 text-[11px] text-slate-300/90 backdrop-blur-md sm:block">
        左键拖拽漫游 · 滚轮缩放 · 右键倾角旋转
      </div>
    </div>
  )
}
