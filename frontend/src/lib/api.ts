import type { TraversalPhase } from './binary-traversal'
export type MaterialFormat = 'example' | 'pdf' | 'pptx'
export type ProjectFormat = 'example' | 'custom'

export interface MaterialSummary {
  id: string
  filename: string
  format: MaterialFormat
  page_count: number
  created_at: string
}

export interface MaterialPage {
  number: number
  text: string
}

export interface MaterialDetail extends MaterialSummary {
  project_id: string
  pages: MaterialPage[]
}

export interface ProjectSummary {
  id: string
  title: string
  format: ProjectFormat
  created_at: string
  material_count: number
  node_count: number
  explored_count: number
}

export interface NodeProgress {
  explored: boolean
  mastered: boolean
  attempts: number
  selected_option: number | null
}

export interface Prediction {
  question: string
  options: string[]
  answer_index: number
  explanation: string
}

export interface LabFrame {
  id: string
  text: string
  nodes: { id: string; label: string }[]
  links: { source: string; target: string }[]
  focus: string[]
  queue: string[]
  visited: string[]
  checkpoint: Prediction | null
}

export interface LabBlock {
  type: 'lab'
  title: string
  view: 'chain-insert' | 'bfs'
  directed: boolean
  frames: LabFrame[]
}

export type Block =
  | LabBlock
  | ({ type: 'prediction'; title: string } & Prediction)
  | { type: 'binary-traversal'; title: string; root: string; children: Record<string, [string | null, string | null]>;
      mode: 'orders' | 'stack' | 'queue' | 'leaves' | 'height' | 'expression' | 'reconstruct';
      labels?: Record<string, string>; default_order?: 'pre' | 'in' | 'post';
      prediction?: (Prediction & { node: string; phase?: TraversalPhase }) | null;
      code_lines?: Partial<Record<TraversalPhase, number>> | null }
  | { type: 'tree-representation'; title: string; root: string; children: Record<string, string[]>; challenge_node?: string | null }
  | { type: 'text'; title: string; text: string }
  | { type: 'formula'; title: string; latex: string; text: string }
  | { type: 'steps'; title: string; steps: Array<{ title: string; text: string }> }
  | { type: 'diagram'; title: string; layout: 'flow' | 'compare'; items: Array<{ title: string; text: string }> }

export interface SourceRef {
  material_id: string
  page: number
}

export interface LessonImage {
  source: SourceRef
  caption: string
  notes: Array<{ label: string; detail: string; x: number; y: number }>
}

export interface LessonCode {
  source: SourceRef
  text: string
  notes: Array<{ line: number; detail: string }>
}

export type LessonPageKind =
  | 'hook' | 'intuition' | 'formal' | 'demo' | 'counter' | 'transfer' | 'close'

export type NodeLevel = 'domain' | 'chapter' | 'section' | 'leaf'

export interface LessonPage {
  id: string
  title: string
  introduction: string
  stage?: 'why' | 'what' | 'how' | 'interact' | 'warning' | null
  kind?: LessonPageKind | null
  claim?: string | null
  sources?: SourceRef[]
  next_node_id?: string | null
  images: LessonImage[]
  code: LessonCode | null
  blocks: Block[]
  trace: { values: number[]; target: number } | null
  degraded?: boolean
  placeholder?: boolean
  review_flags?: string[] // 内部审计文案，学生端禁止原样展示！
}

export interface Lesson {
  pages: LessonPage[]
  practice_count: number
  practice_pending?: boolean
  goal?: string | null
  status?: 'ready' | 'partial' | 'failed'
  source?: 'scripted' | 'legacy' | 'builtin'
  review_flags?: string[] // 学生端禁止原样展示
}

export interface PracticeFeedback {
  selected_option: number
  answer_index: number
  correct: boolean
  explanation: string
  hint?: string | null
  review_page: string
}

interface PracticeSet {
  questions: Array<{ question: string; options: string[]; review_page: string }>
  result: PracticeFeedback[] | null
}

export type PonderShape = 'box' | 'circle' | 'bar' | 'pill'
export type PonderState = 'default' | 'active' | 'accent' | 'done' | 'muted' | 'warn'

export interface PonderItem {
  id: string
  label: string
  sublabel?: string | null
  role?: string | null
  shape: PonderShape
  x: number
  y: number
  w?: number | null
  h?: number | null
  state: PonderState
}

export interface PonderLink {
  source: string
  target: string
  directed?: boolean
  dashed?: boolean
  label?: string | null
  state: PonderState
}

export interface PonderStep {
  title: string
  callout: string
  point_at?: string | null
  duration_ms: number
  items: PonderItem[]
  links: PonderLink[]
}

export interface PonderScene {
  title: string
  steps: PonderStep[]
}

export interface KnowledgeNode {
  id: string
  title: string
  summary: string
  level?: NodeLevel
  parent_id?: string | null
  icon?: string | null
  icon_svg?: string | null
  ponder?: PonderScene | null
  source_pages: number[]
  source_refs: SourceRef[]
  blocks: Block[]
  quiz: { question: string; options: string[] } | null
  lesson?: Lesson | null
  can_generate_lab?: boolean
}

export interface Region {
  id: string
  title: string
  summary: string
  nodes: KnowledgeNode[]
}

export interface ExplorationMap {
  id: string
  title: string
  route: string
  children: ExplorationMap[]
  node_ids: string[]
}

export interface Project {
  id: string
  title: string
  description: string
  format: ProjectFormat
  created_at: string
  exploration_map?: ExplorationMap | null
  source_coverage?: { total: number; unmapped: SourceRef[] }
  regions: Region[]
  edges: Array<{ source: string; target: string; label: string }>
  materials: MaterialSummary[]
  progress: Record<string, NodeProgress | undefined>
}

export interface LessonJob {
  state: 'idle' | 'queued' | 'running' | 'ready' | 'failed'
  error: string | null
  retrying?: boolean
  phase?: 'sources' | 'evidence' | 'composition' | 'saving' | string | null
  lesson_status?: 'ready' | 'partial' | 'failed'
  ready_pages?: number
  total_pages?: number
  preview_pages?: LessonPage[]
  project?: Project
  count?: number
}

export interface ServiceStatus {
  model_configured: boolean
  example_id: string
  model_name?: string
  available_models?: string[]
}

export interface ProgressResult {
  progress: NodeProgress
  correct?: boolean
  explanation?: string
}

export interface Citation {
  image_url?: string | null
  material_id: string
  number: number
  text: string
  filename: string
  format: MaterialFormat
}

export interface CitationRef {
  material_id: string
  filename: string
  format: MaterialFormat
  page: number
}

export interface ChatSessionSummary {
  id: string
  project_id: string
  title: string
  created_at: string
  updated_at: string
  message_count: number
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  node_id: string | null
  citations: CitationRef[]
  created_at: string
}

export interface ChatSessionDetail {
  id: string
  project_id: string
  title: string
  created_at: string
  updated_at: string
  messages: ChatMessage[]
}

export interface SendMessageResult {
  session: ChatSessionSummary
  user_message: ChatMessage
  assistant_message: ChatMessage
}

export type ProjectStreamEvent =
  | { stage: 'extracting'; current: number; total: number; filename: string; percent: number }
  | { stage: 'generating'; percent: number }
  | { stage: 'saving'; percent: number }
  | { stage: 'done'; percent: number; project: Project }
  | { stage: 'error'; detail: string }

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, init)
  } catch {
    throw new ApiError('无法连接本地服务，请检查后端是否已启动。')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    throw new ApiError(
      typeof data?.detail === 'string' ? data.detail : '本地服务暂时无法处理请求，请重试。',
      response.ok ? undefined : response.status,
    )
  }
  return data as T
}

function post<T>(path: string, data?: object) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  })
}

export const api = {
  prefetchLessons: (projectId: string) => post<{ accepted: boolean }>(`/projects/${projectId}/lesson-prefetch`),
  lessonPrefetchStatus: (projectId: string, signal: AbortSignal) =>
    request<Record<LessonJob['state'], number>>(`/projects/${projectId}/lesson-prefetch`, { signal }),
  requestLesson: (projectId: string, nodeId: string, retry: boolean) =>
    post<LessonJob>(`/projects/${projectId}/nodes/${nodeId}/lesson-job?retry=${retry}`),
  lessonJob: (projectId: string, nodeId: string, signal: AbortSignal) =>
    request<LessonJob>(`/projects/${projectId}/nodes/${nodeId}/lesson-job`, { signal }),
  requestExperiment: (projectId: string, nodeId: string, retry: boolean) =>
    post<LessonJob>(`/projects/${projectId}/nodes/${nodeId}/lesson-job?experiment=true&retry=${retry}`),
  experimentJob: (projectId: string, nodeId: string, signal: AbortSignal) =>
    request<LessonJob>(`/projects/${projectId}/nodes/${nodeId}/lesson-job?experiment=true`, { signal }),
  requestPractice: (projectId: string, nodeId: string, retry: boolean) =>
    post<LessonJob>(`/projects/${projectId}/nodes/${nodeId}/practice-job?retry=${retry}`),
  practiceJob: (projectId: string, nodeId: string, signal: AbortSignal) =>
    request<LessonJob>(`/projects/${projectId}/nodes/${nodeId}/practice-job`, { signal }),
  lessonReview: (projectId: string, nodeId: string) =>
    request<{ state: 'unseen' | 'learning' | 'review' | 'passed'; page: string | null; hint: string | null }>(
      `/projects/${projectId}/nodes/${nodeId}/lesson-review`,
    ),
  practice: (projectId: string, nodeId: string, set: number) =>
    request<PracticeSet>(`/projects/${projectId}/nodes/${nodeId}/practice/${set}`),
  submitPractice: (projectId: string, nodeId: string, set: number, options: number[]) =>
    post<{ result: PracticeFeedback[]; progress: NodeProgress }>(
      `/projects/${projectId}/nodes/${nodeId}/practice/${set}`, { options },
    ),
  status: () => request<ServiceStatus>('/status'),
  selectModel: (model: string) => post<ServiceStatus>('/model', { model }),
  projects: () => request<ProjectSummary[]>('/projects'),
  project: (id: string) => request<Project>(`/projects/${id}`),
  deleteProject: (id: string) => request<{ deleted: boolean }>(`/projects/${id}`, { method: 'DELETE' }),
  createProjectStream: async (
    title: string,
    files: File[],
    onProgress: (event: ProjectStreamEvent) => void,
    signal?: AbortSignal,
    model?: string,
  ): Promise<Project> => {
    const form = new FormData()
    if (title.trim()) form.append('title', title.trim())
    if (model?.trim()) form.append('model', model.trim())
    for (const file of files) {
      form.append('files', file)
    }
    let response: Response
    try {
      response = await fetch('/api/projects/stream', { method: 'POST', body: form, signal })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new Error('无法连接本地服务，请检查后端是否已启动。')
    }
    if (!response.ok || !response.body) {
      const data = await response.json().catch(() => null)
      throw new Error(typeof data?.detail === 'string' ? data.detail : '创建课件失败，请重试。')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let created: Project | null = null

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const chunks = buffer.split('\n\n')
      buffer = chunks.pop() ?? ''
      for (const chunk of chunks) {
        const line = chunk.split('\n').find(item => item.startsWith('data: '))
        if (!line) continue
        const event = JSON.parse(line.slice(6)) as ProjectStreamEvent
        onProgress(event)
        if (event.stage === 'error') {
          throw new Error(event.detail)
        }
        if (event.stage === 'done') {
          created = event.project
        }
      }
    }
    if (!created) {
      throw new Error('生成流程意外中断，请重试。')
    }
    return created
  },
  material: (projectId: string, materialId: string) => (
    request<MaterialDetail>(`/projects/${projectId}/materials/${materialId}`)
  ),
  materialPage: (projectId: string, materialId: string, page: number) => (
    request<Citation>(`/projects/${projectId}/materials/${materialId}/pages/${page}`)
  ),
  progress: (projectId: string, nodeId: string, action: 'open' | 'mark' | 'answer', option?: number) => (
    post<ProgressResult>(`/projects/${projectId}/nodes/${nodeId}/progress`, { action, option })
  ),
  sessions: (projectId: string) => request<ChatSessionSummary[]>(`/projects/${projectId}/sessions`),
  createSession: (projectId: string, title?: string) => (
    post<ChatSessionSummary>(`/projects/${projectId}/sessions`, title ? { title } : {})
  ),
  session: (projectId: string, sessionId: string) => (
    request<ChatSessionDetail>(`/projects/${projectId}/sessions/${sessionId}`)
  ),
  renameSession: (projectId: string, sessionId: string, title: string) => (
    request<ChatSessionSummary>(`/projects/${projectId}/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    })
  ),
  deleteSession: (projectId: string, sessionId: string) => (
    request<{ deleted: boolean }>(`/projects/${projectId}/sessions/${sessionId}`, { method: 'DELETE' })
  ),
  sendMessage: (projectId: string, sessionId: string, question: string, nodeId: string | null) => (
    post<SendMessageResult>(`/projects/${projectId}/sessions/${sessionId}/messages`, {
      question,
      node_id: nodeId,
    })
  ),
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试。'
}

export function sourceLabel(format: MaterialFormat, page: number) {
  return format === 'pptx' ? `第 ${page} 张幻灯片` : `第 ${page} 页`
}
