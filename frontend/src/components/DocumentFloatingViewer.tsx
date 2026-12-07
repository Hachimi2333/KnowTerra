import { MessageSquare, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { api, errorText, type KnowledgeNode, type NodeProgress, type Project, type Region } from '@/lib/api'
import { LessonReader } from './LessonReader'
import { DocumentCard } from './DocumentCard'

interface DocumentFloatingViewerProps {
  project: Project
  region: Region
  regionIndex: number
  node: KnowledgeNode
  canCloseOnEscape?: boolean
  onClose: () => void
  onAskNode: (node: KnowledgeNode, draft?: string) => void
  modelConfigured: boolean
  onLessonCreated: (next: Project, nodeId: string) => void
  onRelated: (nodeId: string) => void
  onSource: (materialId: string, page: number) => void
  onProgress: (projectId: string, nodeId: string, progress: NodeProgress) => void
}

export function DocumentFloatingViewer({
  project,
  region,
  regionIndex,
  node,
  canCloseOnEscape = true,
  onClose,
  onAskNode,
  modelConfigured,
  onLessonCreated,
  onRelated,
  onSource,
  onProgress,
}: DocumentFloatingViewerProps) {
  const [building, setBuilding] = useState(false)
  const [generationError, setGenerationError] = useState('')

  async function createLesson() {
    setBuilding(true)
    setGenerationError('')
    try {
      onLessonCreated(await api.buildLesson(project.id, node.id), node.id)
    } catch (cause) {
      setGenerationError(errorText(cause))
    } finally {
      setBuilding(false)
    }
  }

  useEffect(() => {
    if (!canCloseOnEscape) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canCloseOnEscape, onClose])

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-background/60 p-3 backdrop-blur-[2px] sm:p-6"
      role="dialog"
      aria-label={node.title}
      onClick={onClose}
    >
      <Card
        className="flex max-h-full w-full flex-col gap-0 overflow-hidden py-0 shadow-xl"
        style={{ maxWidth: node.lesson ? "76rem" : "48rem" }}
        onClick={event => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate">{region.title}</span>
            <span>/</span>
            <span className="truncate font-medium text-foreground">{node.title}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!node.lesson && modelConfigured && (
              <Button type="button" size="sm" disabled={building} onClick={() => void createLesson()}>
                {building ? '正在编排微课…' : '生成微课'}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              onClick={() => onAskNode(node)}
            >
              <MessageSquare className="size-3.5" />
              <span>关联到问答</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="关闭文档"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain" role="region" aria-label="课程阅读区" tabIndex={0}>
          <div className="p-4 sm:p-5">
            {generationError && <Alert variant="destructive"><AlertDescription>{generationError}</AlertDescription></Alert>}
            {node.lesson ? (
              <LessonReader key={node.id} project={project} node={node} lesson={node.lesson}
                onProgress={onProgress} onSource={onSource} onRelated={onRelated}
                onAsk={modelConfigured ? question => onAskNode(node, question) : undefined} />
            ) : (
            <DocumentCard
              project={project}
              region={region}
              regionIndex={regionIndex}
              node={node}
              className="border-t-0 border-r-0 border-b-0 shadow-none"
              onSource={onSource}
              onProgress={onProgress}
            />
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}
