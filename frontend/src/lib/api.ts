export type Format = 'example' | 'pdf' | 'pptx'

export interface WorldSummary {
  id: string
  title: string
  filename: string
  format: Format
  created_at: string
}

export interface NodeProgress {
  explored: boolean
  mastered: boolean
  attempts: number
  selected_option: number | null
}

export type Block =
  | { type: 'text'; title: string; text: string }
  | { type: 'formula'; title: string; latex: string; text: string }
  | { type: 'steps'; title: string; steps: Array<{ title: string; text: string }> }
  | { type: 'diagram'; title: string; layout: 'flow' | 'compare'; items: Array<{ title: string; text: string }> }

export interface KnowledgeNode {
  id: string
  title: string
  summary: string
  source_pages: number[]
  blocks: Block[]
  quiz: { question: string; options: string[] } | null
}

export interface Region {
  id: string
  title: string
  summary: string
  nodes: KnowledgeNode[]
}

export interface World extends WorldSummary {
  description: string
  regions: Region[]
  edges: Array<{ source: string; target: string; label: string }>
  progress: Record<string, NodeProgress | undefined>
}

export interface ServiceStatus {
  model_configured: boolean
  example_id: string
}

export interface ProgressResult {
  progress: NodeProgress
  correct?: boolean
  explanation?: string
}

export interface Citation {
  number: number
  text: string
  filename: string
  format: Format
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  citations?: number[]
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, init)
  } catch {
    throw new Error('无法连接本地服务，请检查后端是否已启动。')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    throw new Error(typeof data?.detail === 'string' ? data.detail : '本地服务暂时无法处理请求，请重试。')
  }
  return data as T
}

function post<T>(path: string, data: object) {
  return request<T>(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
}

export const api = {
  status: () => request<ServiceStatus>('/status'),
  worlds: () => request<WorldSummary[]>('/worlds'),
  world: (id: string) => request<World>(`/worlds/${id}`),
  upload: (file: File) => {
    const data = new FormData()
    data.append('file', file)
    return request<World>('/worlds', { method: 'POST', body: data })
  },
  source: (worldId: string, page: number) => request<Citation>(`/worlds/${worldId}/sources/${page}`),
  progress: (worldId: string, nodeId: string, action: 'open' | 'mark' | 'answer', option?: number) => (
    post<ProgressResult>(`/worlds/${worldId}/nodes/${nodeId}/progress`, { action, option })
  ),
  chat: (worldId: string, question: string, nodeId: string | null, regionId: string | null, history: ChatMessage[]) => (
    post<{ text: string; citations: number[] }>(`/worlds/${worldId}/chat`, {
      question, node_id: nodeId, region_id: regionId,
      history: history.slice(-8).map(({ role, text }) => ({ role, text: text.slice(0, 2800) })),
    })
  ),
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试。'
}

export function sourceLabel(format: Format, page: number) {
  return format === 'pptx' ? `第 ${page} 张幻灯片` : `第 ${page} 页`
}
