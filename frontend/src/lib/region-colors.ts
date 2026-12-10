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
    dot: 'bg-zinc-900 dark:bg-zinc-200',
    border: 'border-l-zinc-900 dark:border-l-zinc-200',
    circleBorder: 'border-zinc-700/75 dark:border-zinc-400/75',
    circleSurface: 'bg-zinc-100/95 dark:bg-zinc-900/92',
    icon: 'text-zinc-900 dark:text-zinc-100',
    badge: 'bg-zinc-200/80 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100',
    stroke: '#71717a',
  },
  {
    dot: 'bg-blue-600 dark:bg-blue-400',
    border: 'border-l-blue-600 dark:border-l-blue-400',
    circleBorder: 'border-blue-600/75 dark:border-blue-400/75',
    circleSurface: 'bg-blue-50/95 dark:bg-blue-950/75',
    icon: 'text-blue-700 dark:text-blue-300',
    badge: 'bg-blue-100/80 text-blue-800 dark:bg-blue-950/80 dark:text-blue-200',
    stroke: '#3b82f6',
  },
  {
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    border: 'border-l-emerald-600 dark:border-l-emerald-400',
    circleBorder: 'border-emerald-600/75 dark:border-emerald-400/75',
    circleSurface: 'bg-emerald-50/95 dark:bg-emerald-950/75',
    icon: 'text-emerald-700 dark:text-emerald-300',
    badge: 'bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200',
    stroke: '#10b981',
  },
  {
    dot: 'bg-amber-600 dark:bg-amber-400',
    border: 'border-l-amber-600 dark:border-l-amber-400',
    circleBorder: 'border-amber-600/75 dark:border-amber-400/75',
    circleSurface: 'bg-amber-50/95 dark:bg-amber-950/75',
    icon: 'text-amber-700 dark:text-amber-300',
    badge: 'bg-amber-100/80 text-amber-900 dark:bg-amber-950/80 dark:text-amber-200',
    stroke: '#f59e0b',
  },
  {
    dot: 'bg-rose-600 dark:bg-rose-400',
    border: 'border-l-rose-600 dark:border-l-rose-400',
    circleBorder: 'border-rose-600/75 dark:border-rose-400/75',
    circleSurface: 'bg-rose-50/95 dark:bg-rose-950/75',
    icon: 'text-rose-700 dark:text-rose-300',
    badge: 'bg-rose-100/80 text-rose-800 dark:bg-rose-950/80 dark:text-rose-200',
    stroke: '#f43f5e',
  },
  {
    dot: 'bg-cyan-600 dark:bg-cyan-400',
    border: 'border-l-cyan-600 dark:border-l-cyan-400',
    circleBorder: 'border-cyan-600/75 dark:border-cyan-400/75',
    circleSurface: 'bg-cyan-50/95 dark:bg-cyan-950/75',
    icon: 'text-cyan-700 dark:text-cyan-300',
    badge: 'bg-cyan-100/80 text-cyan-800 dark:bg-cyan-950/80 dark:text-cyan-200',
    stroke: '#06b6d4',
  },
  {
    dot: 'bg-slate-500 dark:bg-slate-400',
    border: 'border-l-slate-500 dark:border-l-slate-400',
    circleBorder: 'border-slate-500/75 dark:border-slate-400/75',
    circleSurface: 'bg-slate-100/95 dark:bg-slate-900/85',
    icon: 'text-slate-700 dark:text-slate-300',
    badge: 'bg-slate-200/80 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    stroke: '#64748b',
  },
]

export function regionTone(index: number): RegionTone {
  return REGION_TONES[index % REGION_TONES.length]
}
