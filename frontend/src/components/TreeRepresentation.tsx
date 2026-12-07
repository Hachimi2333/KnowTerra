import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export function TreeRepresentation({ root, children }: { root: string; children: Record<string, string[]> }) {
  const [selected, setSelected] = useState(root)
  const [view, setView] = useState<'original' | 'pointers'>('original')
  const node = Object.hasOwn(children, selected) ? selected : root
  const labels = Object.keys(children)
  const parent = labels.find(label => children[label].includes(node))
  const siblings = parent === undefined ? [] : children[parent]
  const nextSibling = siblings[siblings.indexOf(node) + 1]
  const firstChild = children[node][0]

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={node} onValueChange={setSelected}>
          <SelectTrigger aria-label="选择树结点">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {labels.map(label => <SelectItem key={label} value={label}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <ToggleGroup type="single" value={view} variant="outline"
          onValueChange={value => { if (value === 'original' || value === 'pointers') setView(value) }}>
          <ToggleGroupItem value="original">原树关系</ToggleGroupItem>
          <ToggleGroupItem value="pointers">儿子–兄弟指针</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div aria-live="polite" className="space-y-3 text-sm">
        {view === 'original' ? (
          <>
            <p>{node} 的父结点 <strong>{parent ?? '空'}</strong></p>
            <div className="flex flex-wrap items-center gap-2">
              <span>{node} 的直接孩子</span>
              {children[node].map(child => <Badge variant="outline" key={child}>{child}</Badge>)}
              {!firstChild && <Badge variant="secondary">空</Badge>}
            </div>
          </>
        ) : (
          <>
            <p>{node}.FirstChild（Left） <strong>{firstChild ?? '空'}</strong></p>
            <p>{node}.NextSibling（Right） <strong>{nextSibling ?? '空'}</strong></p>
            <div className="flex flex-wrap items-center gap-2">
              <span>从首个孩子沿兄弟指针</span>
              {children[node].map((child, index) => (
                <span className="inline-flex items-center gap-2" key={child}>
                  {index > 0 && <ArrowRight className="size-3 text-muted-foreground" aria-hidden />}
                  <Badge variant="outline">{child}</Badge>
                </span>
              ))}
              {firstChild && <ArrowRight className="size-3 text-muted-foreground" aria-hidden />}
              <Badge variant="secondary">空</Badge>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
