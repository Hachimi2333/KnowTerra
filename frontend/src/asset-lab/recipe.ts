export const shapes = {
  A01: '新月海湾',
  A02: '双生岛',
  A03: '环形天井',
  A04: '风脊长洲',
  A05: '三峰岬',
  A06: '碎玉群岛',
  A07: '层阶高地',
  A08: '六瓣星洲',
} as const
export const walls = {
  B01: '玄武岩柱',
  B02: '倒悬峰',
  B03: '晶矿脉',
  B04: '沉积岩',
  B05: '古树根',
  B06: '机械遗迹',
  B07: '石拱廊',
  B08: '冰川',
}
export const landmarks = { D01: '晨风磨坊', D02: '星象观测台' } as const
export const slots = { shape: shapes, wall: walls, landmark: landmarks }
export type Recipe = { [K in keyof typeof slots]: keyof (typeof slots)[K] }
export type ShapeId = Recipe['shape']
export type LandmarkId = Recipe['landmark']
export type Mode = 'group' | 'world' | 'shape' | 'landmark' | 'crystal'
export const initial: Recipe = { shape: 'A01', wall: 'B01', landmark: 'D01' }
export const storageKey = 'knowterra:asset-lab:v1'
export const keys = Object.keys(slots) as (keyof Recipe)[]
export const unlocked = Object.fromEntries(keys.map((k) => [k, false])) as Record<keyof Recipe, boolean>
export function loadRecipe(): Recipe | null {
  try {
    const source = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (!source) return null
    const recipe = { ...initial }
    for (const key of keys)
      if (typeof source[key] === 'string' && Object.hasOwn(slots[key], source[key]))
        Object.assign(recipe, { [key]: source[key] })
    return recipe
  } catch {
    return null
  }
}
export function shuffle(current: Recipe, fixed: typeof unlocked): Recipe {
  const result = { ...current }
  for (const key of keys) {
    if (fixed[key]) continue
    const choices = Object.keys(slots[key]).filter((id) => id !== current[key])
    if (choices.length) Object.assign(result, { [key]: choices[Math.floor(Math.random() * choices.length)] })
  }
  return result
}
