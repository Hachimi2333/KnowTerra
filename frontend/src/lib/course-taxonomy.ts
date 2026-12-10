import type { ProjectSummary } from './api'

export interface CourseItem {
  id: string
  name: string
}

export interface CourseGroup {
  id: string
  name: string
  courses: CourseItem[]
}

export interface CourseTaxonomy {
  groups: CourseGroup[]
  /** Maps courseware (project) id -> courseId */
  assignments: Record<string, string>
}

export interface ProjectLocation {
  group: CourseGroup
  course: CourseItem
}

const STORAGE_KEY = 'knowterra-taxonomy-v1'

const DEFAULT_GROUP_ID = 'group-cs-core'
const DEFAULT_COURSE_ID = 'course-data-structures'
const BUILTIN_DS_IDS = new Set(['example', 'tree-representation', 'binary-tree-traversal'])

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function createDefaultTaxonomy(): CourseTaxonomy {
  return {
    groups: [
      {
        id: DEFAULT_GROUP_ID,
        name: '计算机基础',
        courses: [
          {
            id: DEFAULT_COURSE_ID,
            name: '数据结构',
          },
        ],
      },
    ],
    assignments: {
      example: DEFAULT_COURSE_ID,
      'tree-representation': DEFAULT_COURSE_ID,
      'binary-tree-traversal': DEFAULT_COURSE_ID,
    },
  }
}

function isValidTaxonomy(value: unknown): value is CourseTaxonomy {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.groups) || record.groups.length === 0) return false
  if (!record.assignments || typeof record.assignments !== 'object') return false
  return record.groups.every(
    group =>
      group &&
      typeof group === 'object' &&
      typeof (group as CourseGroup).id === 'string' &&
      typeof (group as CourseGroup).name === 'string' &&
      Array.isArray((group as CourseGroup).courses),
  )
}

export function loadTaxonomy(): CourseTaxonomy {
  if (typeof window === 'undefined') return createDefaultTaxonomy()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createDefaultTaxonomy()
    const parsed: unknown = JSON.parse(raw)
    if (!isValidTaxonomy(parsed)) return createDefaultTaxonomy()
    return ensureNonEmptyTaxonomy(parsed)
  } catch {
    return createDefaultTaxonomy()
  }
}

export function saveTaxonomy(taxonomy: CourseTaxonomy): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(taxonomy))
  } catch {
    // Ignore storage quota errors in restricted browser modes.
  }
}

function ensureNonEmptyTaxonomy(taxonomy: CourseTaxonomy): CourseTaxonomy {
  const groups = taxonomy.groups.length
    ? taxonomy.groups.map(group => ({
        ...group,
        name: group.name.trim() || '未命名分组',
        courses: group.courses.map(course => ({
          ...course,
          name: course.name.trim() || '未命名课程',
        })),
      }))
    : createDefaultTaxonomy().groups

  const hasAnyCourse = groups.some(group => group.courses.length > 0)
  if (!hasAnyCourse) {
    groups[0] = {
      ...groups[0],
      courses: [{ id: DEFAULT_COURSE_ID, name: '默认课程' }],
    }
  }
  return { groups, assignments: { ...taxonomy.assignments } }
}

export function firstCourseId(taxonomy: CourseTaxonomy): string {
  for (const group of taxonomy.groups) {
    if (group.courses.length > 0) return group.courses[0].id
  }
  return DEFAULT_COURSE_ID
}

export function allCourseIds(taxonomy: CourseTaxonomy): Set<string> {
  const ids = new Set<string>()
  for (const group of taxonomy.groups) {
    for (const course of group.courses) {
      ids.add(course.id)
    }
  }
  return ids
}

export function reconcileTaxonomy(
  taxonomy: CourseTaxonomy,
  projects: ProjectSummary[],
): CourseTaxonomy {
  const safe = ensureNonEmptyTaxonomy(taxonomy)
  const validCourses = allCourseIds(safe)
  const fallbackCourse = firstCourseId(safe)
  const dsCourse = validCourses.has(DEFAULT_COURSE_ID) ? DEFAULT_COURSE_ID : fallbackCourse
  const activeProjectIds = new Set(projects.map(item => item.id))

  const nextAssignments: Record<string, string> = {}
  for (const [projectId, courseId] of Object.entries(safe.assignments)) {
    if (activeProjectIds.has(projectId) && validCourses.has(courseId)) {
      nextAssignments[projectId] = courseId
    }
  }

  for (const item of projects) {
    if (!nextAssignments[item.id]) {
      nextAssignments[item.id] = BUILTIN_DS_IDS.has(item.id) || item.format === 'example'
        ? dsCourse
        : fallbackCourse
    }
  }

  return {
    groups: safe.groups,
    assignments: nextAssignments,
  }
}

export function locateProject(
  taxonomy: CourseTaxonomy,
  projectId: string | null | undefined,
): ProjectLocation | null {
  if (!projectId) return null
  const assignedCourseId = taxonomy.assignments[projectId]
  if (assignedCourseId) {
    for (const group of taxonomy.groups) {
      const course = group.courses.find(item => item.id === assignedCourseId)
      if (course) return { group, course }
    }
  }
  for (const group of taxonomy.groups) {
    if (group.courses.length > 0) {
      return { group, course: group.courses[0] }
    }
  }
  return null
}

export function addGroup(taxonomy: CourseTaxonomy, name: string): { taxonomy: CourseTaxonomy; groupId: string } {
  const clean = name.trim().slice(0, 40) || '新建分组'
  const groupId = uid('group')
  const courseId = uid('course')
  return {
    groupId,
    taxonomy: {
      ...taxonomy,
      groups: [
        ...taxonomy.groups,
        { id: groupId, name: clean, courses: [{ id: courseId, name: '默认课程' }] },
      ],
    },
  }
}

export function renameGroup(taxonomy: CourseTaxonomy, groupId: string, name: string): CourseTaxonomy {
  const clean = name.trim().slice(0, 40)
  if (!clean) return taxonomy
  return {
    ...taxonomy,
    groups: taxonomy.groups.map(group => (group.id === groupId ? { ...group, name: clean } : group)),
  }
}

export function deleteGroup(taxonomy: CourseTaxonomy, groupId: string): CourseTaxonomy {
  if (taxonomy.groups.length <= 1) return taxonomy
  const target = taxonomy.groups.find(group => group.id === groupId)
  if (!target) return taxonomy
  const remaining = taxonomy.groups.filter(group => group.id !== groupId)
  const safeRemaining = ensureNonEmptyTaxonomy({ groups: remaining, assignments: taxonomy.assignments })
  const fallback = firstCourseId(safeRemaining)
  const removedCourseIds = new Set(target.courses.map(course => course.id))
  const nextAssignments: Record<string, string> = {}
  for (const [projectId, courseId] of Object.entries(taxonomy.assignments)) {
    nextAssignments[projectId] = removedCourseIds.has(courseId) ? fallback : courseId
  }
  return {
    groups: safeRemaining.groups,
    assignments: nextAssignments,
  }
}

export function addCourse(
  taxonomy: CourseTaxonomy,
  groupId: string,
  name: string,
): { taxonomy: CourseTaxonomy; courseId: string } {
  const clean = name.trim().slice(0, 40) || '新建课程'
  const courseId = uid('course')
  return {
    courseId,
    taxonomy: {
      ...taxonomy,
      groups: taxonomy.groups.map(group =>
        group.id === groupId
          ? { ...group, courses: [...group.courses, { id: courseId, name: clean }] }
          : group,
      ),
    },
  }
}

export function renameCourse(taxonomy: CourseTaxonomy, courseId: string, name: string): CourseTaxonomy {
  const clean = name.trim().slice(0, 40)
  if (!clean) return taxonomy
  return {
    ...taxonomy,
    groups: taxonomy.groups.map(group => ({
      ...group,
      courses: group.courses.map(course => (course.id === courseId ? { ...course, name: clean } : course)),
    })),
  }
}

export function moveCourseToGroup(
  taxonomy: CourseTaxonomy,
  courseId: string,
  targetGroupId: string,
): CourseTaxonomy {
  let moving: CourseItem | null = null
  const stripped = taxonomy.groups.map(group => {
    const found = group.courses.find(course => course.id === courseId)
    if (found) moving = found
    return { ...group, courses: group.courses.filter(course => course.id !== courseId) }
  })
  if (!moving) return taxonomy
  const item = moving
  return {
    ...taxonomy,
    groups: stripped.map(group =>
      group.id === targetGroupId ? { ...group, courses: [...group.courses, item] } : group,
    ),
  }
}

export function deleteCourse(taxonomy: CourseTaxonomy, courseId: string): CourseTaxonomy {
  const totalCourses = taxonomy.groups.reduce((sum, group) => sum + group.courses.length, 0)
  if (totalCourses <= 1) return taxonomy

  let siblingFallback: string | null = null
  const nextGroups = taxonomy.groups.map(group => {
    const exists = group.courses.some(course => course.id === courseId)
    if (!exists) return group
    const remaining = group.courses.filter(course => course.id !== courseId)
    if (remaining.length > 0) siblingFallback = remaining[0].id
    return { ...group, courses: remaining }
  })

  const fallback = siblingFallback ?? firstCourseId({ groups: nextGroups, assignments: taxonomy.assignments })
  const nextAssignments: Record<string, string> = {}
  for (const [projectId, assigned] of Object.entries(taxonomy.assignments)) {
    nextAssignments[projectId] = assigned === courseId ? fallback : assigned
  }

  return {
    groups: nextGroups,
    assignments: nextAssignments,
  }
}

export function assignProjectToCourse(
  taxonomy: CourseTaxonomy,
  projectId: string,
  courseId: string,
): CourseTaxonomy {
  if (!allCourseIds(taxonomy).has(courseId)) return taxonomy
  return {
    ...taxonomy,
    assignments: {
      ...taxonomy.assignments,
      [projectId]: courseId,
    },
  }
}
