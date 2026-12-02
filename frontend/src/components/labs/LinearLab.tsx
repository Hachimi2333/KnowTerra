import { ArrowRight, RotateCcw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { StepControls } from './StepControls'

export function ListLab({ linked }: { linked: boolean }) {
  const values = [10, 20, 30, 40, 50]
  const [index, setIndex] = useState(0)
  const [step, setStep] = useState(0)
  const current = linked ? step - 1 : step ? index : -1

  return (
    <div className="space-y-4">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={String(index)}
        onValueChange={val => {
          if (val) {
            setIndex(Number(val))
            setStep(0)
          }
        }}
      >
        {values.map((_, idx) => (
          <ToggleGroupItem key={idx} value={String(idx)}>[{idx}]</ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="flex flex-wrap items-center justify-center gap-2 py-2">
        {values.map((value, position) => {
          const isActive = position === current
          const isVisited = linked && position < current
          return (
            <div key={value} className="flex items-center gap-2">
              <Card
                className={cn(
                  'min-w-[74px] gap-1 py-2.5 text-center shadow-none transition-colors',
                  isActive
                    ? 'border-primary bg-primary text-primary-foreground'
                    : isVisited
                      ? 'border-primary/40 bg-secondary text-secondary-foreground'
                      : 'bg-card'
                )}
              >
                <CardContent className="px-3">
                  <div className="text-base font-bold tabular-nums">{value}</div>
                  <div className={cn('text-[11px] tabular-nums', isActive ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                    {linked ? `#${position}` : `${1000 + position * 4}`}
                  </div>
                </CardContent>
              </Card>
              {linked && position < values.length - 1 && (
                <ArrowRight className="size-4 text-muted-foreground" />
              )}
            </div>
          )
        })}
      </div>

      <div className="overflow-hidden rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">下标</TableHead>
              <TableHead>{linked ? '节点' : '地址'}</TableHead>
              <TableHead>值</TableHead>
              <TableHead className="text-right">状态</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {values.map((value, position) => {
              const isActive = position === current
              const isVisited = linked && position < current
              return (
                <TableRow key={value} className={isActive ? 'bg-muted/60 font-medium' : undefined}>
                  <TableCell className="font-mono text-xs">[{position}]</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {linked ? `Node #${position}` : `${1000 + position * 4}`}
                  </TableCell>
                  <TableCell className="tabular-nums">{value}</TableCell>
                  <TableCell className="text-right">
                    {isActive ? (
                      <Badge>命中</Badge>
                    ) : isVisited ? (
                      <Badge variant="secondary">已过</Badge>
                    ) : position === index ? (
                      <Badge variant="outline">目标</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <StepControls step={step} length={linked ? index + 2 : 2} onChange={setStep} />
    </div>
  )
}

export function BufferLab({ queue }: { queue: boolean }) {
  const [items, setItems] = useState(['A', 'B', 'C'])
  const [draft, setDraft] = useState('')
  const endLabel = queue ? '队首' : '栈顶'

  function handlePush(event: FormEvent) {
    event.preventDefault()
    const value = draft.trim()
    if (!value || items.length >= 6) return
    setItems([...items, value])
    setDraft('')
  }

  return (
    <div className="space-y-4">
      <Card className="bg-muted/20 py-4 shadow-none">
        <CardContent className="flex min-h-[70px] flex-wrap items-center justify-center gap-2 px-4">
          {items.map((item, idx) => {
            const isEnd = idx === (queue ? 0 : items.length - 1)
            return (
              <Card
                key={`${item}-${idx}`}
                className={cn(
                  'min-w-[68px] gap-1 py-2 text-center shadow-none',
                  isEnd ? 'border-primary bg-primary text-primary-foreground' : 'bg-card'
                )}
              >
                <CardContent className="px-3">
                  <div className="text-base font-bold">{item}</div>
                  <div className={cn('text-[10px]', isEnd ? 'text-primary-foreground/85' : 'text-muted-foreground')}>
                    {isEnd ? endLabel : `#${idx}`}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </CardContent>
      </Card>

      <form className="flex flex-wrap items-center gap-2" onSubmit={handlePush}>
        <Input
          aria-label="值"
          placeholder="D"
          maxLength={3}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          className="w-28"
        />
        <Button type="submit" size="sm" disabled={items.length >= 6 || !draft.trim()}>
          {queue ? '入队' : '压栈'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!items.length}
          onClick={() => {
            setItems(queue ? items.slice(1) : items.slice(0, -1))
          }}
        >
          {queue ? '出队' : '弹栈'}
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="重置"
          onClick={() => {
            setItems(['A', 'B', 'C'])
            setDraft('')
          }}
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </form>
    </div>
  )
}

export function StabilityLab() {
  const [mode, setMode] = useState<'original' | 'stable' | 'changed'>('original')
  const names =
    mode === 'original'
      ? ['3·A', '1·C', '3·B', '2·D']
      : mode === 'stable'
        ? ['1·C', '2·D', '3·A', '3·B']
        : ['1·C', '2·D', '3·B', '3·A']

  return (
    <div className="space-y-4">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={mode}
        onValueChange={val => {
          if (val === 'original' || val === 'stable' || val === 'changed') setMode(val)
        }}
      >
        <ToggleGroupItem value="original">原始</ToggleGroupItem>
        <ToggleGroupItem value="stable">稳定</ToggleGroupItem>
        <ToggleGroupItem value="changed">不稳定</ToggleGroupItem>
      </ToggleGroup>

      <Card className="bg-muted/20 py-4 shadow-none">
        <CardContent className="flex flex-wrap items-center justify-center gap-3 px-4">
          {names.map(value => {
            const isSameKey = value.startsWith('3')
            return (
              <Card
                key={value}
                className={cn(
                  'min-w-[72px] py-3 text-center shadow-none',
                  isSameKey ? 'border-primary bg-primary text-primary-foreground' : 'bg-card'
                )}
              >
                <CardContent className="px-3 text-sm font-semibold">{value}</CardContent>
              </Card>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}
