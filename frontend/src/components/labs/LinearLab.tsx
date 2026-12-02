import { ArrowRight, RotateCcw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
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

  const note = step === 0
    ? linked
      ? '从头节点开始，沿后继指针逐个遍历访问。'
      : '每个元素占 4 字节，选择目标下标后执行 O(1) 寻址读取。'
    : linked
      ? current === index
        ? `成功读取 ${values[current]}，本次共遍历 ${step} 个节点。`
        : `经过第 ${current} 个节点，继续沿后继引用前进。`
      : `起始地址 1000 + 4 × ${index} = ${1000 + index * 4}，直接定位读取 ${values[index]}。`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">目标下标</span>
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
      </div>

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
                    {linked ? `节点 ${position}` : `地址 ${1000 + position * 4}`}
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
              <TableHead>{linked ? '节点编号' : '内存地址'}</TableHead>
              <TableHead>存储值</TableHead>
              <TableHead className="text-right">访问状态</TableHead>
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
                    {linked ? `Node #${position}` : `0x${(1000 + position * 4).toString()}`}
                  </TableCell>
                  <TableCell className="tabular-nums">{value}</TableCell>
                  <TableCell className="text-right">
                    {isActive ? (
                      <Badge>命中读取</Badge>
                    ) : isVisited ? (
                      <Badge variant="secondary">已途径</Badge>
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

      <Alert className="bg-muted/40">
        <AlertDescription aria-live="polite" className="text-sm text-foreground">{note}</AlertDescription>
      </Alert>

      <StepControls step={step} length={linked ? index + 2 : 2} onChange={setStep} />
    </div>
  )
}

export function BufferLab({ queue }: { queue: boolean }) {
  const [items, setItems] = useState(['A', 'B', 'C'])
  const [draft, setDraft] = useState('')
  const [removed, setRemoved] = useState('')
  const endLabel = queue ? '队首' : '栈顶'

  function handlePush(event: FormEvent) {
    event.preventDefault()
    const value = draft.trim()
    if (!value || items.length >= 6) return
    setItems([...items, value])
    setDraft('')
    setRemoved('')
  }

  return (
    <div className="space-y-4">
      <div className="flex min-h-[86px] flex-wrap items-center justify-center gap-2 rounded-lg border bg-muted/20 p-4">
        {items.length ? (
          items.map((item, idx) => {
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
          })
        ) : (
          <p className="text-sm text-muted-foreground">容器当前为空</p>
        )}
      </div>

      <form className="flex flex-wrap items-center gap-2" onSubmit={handlePush}>
        <Input
          aria-label="要加入的值"
          placeholder="输入值 (如 D)"
          maxLength={3}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          className="w-32"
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
            setRemoved(queue ? items[0] : items[items.length - 1])
            setItems(queue ? items.slice(1) : items.slice(0, -1))
          }}
        >
          {queue ? '出队' : '弹栈'}
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="重置演示"
          onClick={() => {
            setItems(['A', 'B', 'C'])
            setDraft('')
            setRemoved('')
          }}
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </form>

      <Alert className="bg-muted/40">
        <AlertDescription aria-live="polite" className="text-sm text-foreground">
          {removed ? `从${endLabel}取出了 ${removed}。` : `观察每次操作：下一次取出的元素总在${endLabel}。`}
        </AlertDescription>
      </Alert>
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

  const description =
    mode === 'original'
      ? '只按数字键排序，观察同为 3 的 A 和 B 的初始相对位置。'
      : mode === 'stable'
        ? '稳定排序：3·A 仍然在 3·B 之前，保留了原有相对顺序。'
        : '不稳定排序：数字虽然有序，但 3·B 跑到了 3·A 前面。'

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
        <ToggleGroupItem value="original">原始输入</ToggleGroupItem>
        <ToggleGroupItem value="stable">保序结果（稳定）</ToggleGroupItem>
        <ToggleGroupItem value="changed">换序结果（不稳定）</ToggleGroupItem>
      </ToggleGroup>

      <div className="flex flex-wrap items-center justify-center gap-3 rounded-lg border bg-muted/20 p-4">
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
      </div>

      <Alert className="bg-muted/40">
        <AlertDescription aria-live="polite" className="text-sm text-foreground">{description}</AlertDescription>
      </Alert>
    </div>
  )
}
