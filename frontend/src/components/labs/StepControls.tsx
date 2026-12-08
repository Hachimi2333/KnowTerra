import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'

interface StepControlsProps {
  step: number
  length: number
  onChange: (step: number) => void
  nextDisabled?: boolean
  lastReachable?: number
  onReset?: () => void
}

export function StepControls({ step, length, onChange, nextDisabled, lastReachable, onReset }: StepControlsProps) {
  if (length <= 1) return null
  return (
    <div className="flex items-center gap-2 pt-2">
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label="重置演示"
        onClick={onReset ?? (() => onChange(0))}
      >
        <RotateCcw className="size-3.5" />
      </Button>
      <Slider
        aria-label="演示进度"
        className="flex-1"
        min={0}
        max={length - 1}
        step={1}
        value={[step]}
          onValueChange={([value]) => onChange(Math.min(value, lastReachable ?? length - 1))}
      />
      <Badge variant="secondary" className="min-w-12 justify-center font-mono text-xs tabular-nums">
        {step + 1} / {length}
      </Badge>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="上一步"
          disabled={step === 0}
          onClick={() => onChange(step - 1)}
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="下一步"
          disabled={nextDisabled || step === length - 1}
          onClick={() => onChange(step + 1)}
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}
