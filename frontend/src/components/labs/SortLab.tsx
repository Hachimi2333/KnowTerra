import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { StepControls } from './StepControls'

type SortFrame = { values: number[]; active: number[] }

function sortFrames(id: string, input: number[]): SortFrame[] {
  const values = [...input]
  const frames: SortFrame[] = [{ values: [...values], active: [] }]
  const record = (active: number[]) => frames.push({ values: [...values], active })

  if (id === 'insertion') {
    for (let i = 1; i < values.length; i++) {
      const next = values[i]
      let j = i
      while (j > 0 && values[j - 1] > next) {
        values[j] = values[j - 1]
        j--
      }
      values[j] = next
      record([j, i])
    }
  } else if (id === 'merge') {
    const merge = (start: number, end: number) => {
      if (end - start < 2) return
      const middle = Math.floor((start + end) / 2)
      merge(start, middle)
      merge(middle, end)
      const left = values.slice(start, middle)
      const right = values.slice(middle, end)
      let a = 0
      let b = 0
      for (let i = start; i < end; i++) {
        values[i] = b >= right.length || (a < left.length && left[a] <= right[b]) ? left[a++] : right[b++]
      }
      record(Array.from({ length: end - start }, (_, index) => start + index))
    }
    merge(0, values.length)
  } else {
    const quick = (start: number, end: number) => {
      if (start >= end) return
      const pivot = values[end]
      let border = start
      for (let i = start; i < end; i++) {
        if (values[i] < pivot) {
          ;[values[border], values[i]] = [values[i], values[border]]
          border++
        }
      }
      ;[values[border], values[end]] = [values[end], values[border]]
      record([border])
      quick(start, border - 1)
      quick(border + 1, end)
    }
    quick(0, values.length - 1)
  }

  return frames
}

const chartConfig = {
  value: { label: '值', color: 'var(--chart-3)' },
  active: { label: '活动', color: 'var(--chart-1)' },
} satisfies ChartConfig

export function SortLab({ id }: { id: string }) {
  const [preset, setPreset] = useState<'mixed' | 'reversed'>('mixed')
  const [step, setStep] = useState(0)

  const frames = useMemo(
    () => sortFrames(id, preset === 'reversed' ? [6, 5, 4, 3, 2, 1] : [4, 2, 5, 1, 6, 3]),
    [id, preset]
  )
  const frame = frames[Math.min(step, frames.length - 1)]
  const chartData = frame.values.map((value, index) => ({
    slot: `[${index}]`,
    value,
    isActive: frame.active.includes(index),
  }))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={preset}
          onValueChange={val => {
            if (val === 'mixed' || val === 'reversed') {
              setPreset(val)
              setStep(0)
            }
          }}
        >
          <ToggleGroupItem value="mixed">混合</ToggleGroupItem>
          <ToggleGroupItem value="reversed">逆序</ToggleGroupItem>
        </ToggleGroup>

        {step === frames.length - 1 && <Badge>有序</Badge>}
      </div>

      <ChartContainer config={chartConfig} className="h-[200px] w-full">
        <BarChart data={chartData} margin={{ top: 20, right: 12, left: -16, bottom: 4 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="slot" tickLine={false} axisLine={false} />
          <YAxis domain={[0, 7]} ticks={[0, 2, 4, 6]} tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent hideIndicator />} />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            <LabelList dataKey="value" position="top" className="fill-foreground text-xs font-semibold" />
            {chartData.map((entry, idx) => (
              <Cell
                key={idx}
                fill={entry.isActive ? 'var(--color-active)' : 'var(--color-value)'}
              />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>

      <StepControls step={step} length={frames.length} onChange={setStep} />
    </div>
  )
}
