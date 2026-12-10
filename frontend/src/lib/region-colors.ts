export interface RegionTone {
  dot: string
  border: string
  circleBorder: string
  circleSurface: string
  icon: string
  badge: string
  stroke: string
}

const REGION_TONES: RegionTone[] = [
  {
    dot: 'bg-zinc-900 dark:bg-zinc-100',
    border: 'border-l-zinc-900 dark:border-l-zinc-100',
    circleBorder: 'border-zinc-700/80 dark:border-zinc-300/80',
    circleSurface: 'bg-zinc-100/90 dark:bg-zinc-800/80',
    icon: 'text-zinc-900 dark:text-zinc-100',
    badge: 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200',
    stroke: '#52525b',
  },
  {
    dot: 'bg-blue-600 dark:bg-blue-400',
    border: 'border-l-blue-600 dark:border-l-blue-400',
    circleBorder: 'border-blue-600/80 dark:border-blue-400/80',
    circleSurface: 'bg-blue-50/95 dark:bg-blue-950/65',
    icon: 'text-blue-700 dark:text-blue-300',
    badge: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
    stroke: '#2563eb',
  },
  {
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    border: 'border-l-emerald-600 dark:border-l-emerald-400',
    circleBorder: 'border-emerald-600/80 dark:border-emerald-400/80',
    circleSurface: 'bg-emerald-50/95 dark:bg-emerald-950/65',
    icon: 'text-emerald-700 dark:text-emerald-300',
    badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    stroke: '#059669',
  },
  {
    dot: 'bg-amber-600 dark:bg-amber-400',
    border: 'border-l-amber-600 dark:border-l-amber-400',
    circleBorder: 'border-amber-600/80 dark:border-amber-400/80',
    circleSurface: 'bg-amber-50/95 dark:bg-amber-950/65',
    icon: 'text-amber-700 dark:text-amber-300',
    badge: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    stroke: '#d97706',
  },
  {
    dot: 'bg-rose-600 dark:bg-rose-400',
    border: 'border-l-rose-600 dark:border-l-rose-400',
    circleBorder: 'border-rose-600/80 dark:border-rose-400/80',
    circleSurface: 'bg-rose-50/95 dark:bg-rose-950/65',
    icon: 'text-rose-700 dark:text-rose-300',
    badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    stroke: '#e11d48',
  },
  {
    dot: 'bg-cyan-600 dark:bg-cyan-400',
    border: 'border-l-cyan-600 dark:border-l-cyan-400',
    circleBorder: 'border-cyan-600/80 dark:border-cyan-400/80',
    circleSurface: 'bg-cyan-50/95 dark:bg-cyan-950/65',
    icon: 'text-cyan-700 dark:text-cyan-300',
    badge: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300',
    stroke: '#0891b2',
  },
  {
    dot: 'bg-slate-500 dark:bg-slate-400',
    border: 'border-l-slate-500 dark:border-l-slate-400',
    circleBorder: 'border-slate-500/80 dark:border-slate-400/80',
    circleSurface: 'bg-slate-100/95 dark:bg-slate-800/70',
    icon: 'text-slate-700 dark:text-slate-300',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    stroke: '#64748b',
  },
]

export function regionTone(index: number): RegionTone {
  return REGION_TONES[index % REGION_TONES.length]
}
