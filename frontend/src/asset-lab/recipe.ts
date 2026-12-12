export const shapes = { A01: '新月海湾', A02: '双生岛', A03: '环形天井' } as const
export const landmarks = { D01: '晨风磨坊', D02: '星象观测台' } as const
export type ShapeId = keyof typeof shapes
export type LandmarkId = keyof typeof landmarks
export type Recipe = { shape: ShapeId; landmark: LandmarkId }
export type Mode = 'group' | 'world' | 'shape' | 'landmark' | 'crystal'
export const initial: Recipe = { shape: 'A01', landmark: 'D01' }
export const storageKey = 'knowterra:asset-lab:v1'
export function loadRecipe(): Recipe | null {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (
      typeof data?.shape === 'string' &&
      Object.hasOwn(shapes, data.shape) &&
      typeof data.landmark === 'string' &&
      Object.hasOwn(landmarks, data.landmark)
    ) {
      return { shape: data.shape, landmark: data.landmark }
    }
  } catch {
    /* Private storage may be disabled. */
  }
  return null
}

export function shuffle(current: Recipe, fixed: Record<keyof Recipe, boolean>): Recipe {
  const candidates = (Object.keys(shapes) as ShapeId[])
    .flatMap((shape) => (Object.keys(landmarks) as LandmarkId[]).map((landmark) => ({ shape, landmark })))
    .filter(
      (r) =>
        (!fixed.shape || r.shape === current.shape) && (!fixed.landmark || r.landmark === current.landmark),
    )
    .filter((r) => r.shape !== current.shape || r.landmark !== current.landmark)
  return candidates[Math.floor(Math.random() * candidates.length)] ?? current
}
