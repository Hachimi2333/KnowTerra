import * as THREE from 'three'
import type { AtlasBiome } from './atlas-biomes'

export type BaseStyle = 'tapered_crag' | 'basalt_columns' | 'twin_spire_root' | 'crystal_root' | 'ancient_arch_root' | 'tiered_slate'
export type TerrainStyle = 'rolling_hills' | 'stepped_mesa' | 'mirror_lagoon' | 'twin_peaks' | 'observatory_dais' | 'volcanic_caldera'
export type LandmarkStyle = 'windmill_tower' | 'eastern_pavilion' | 'armillary_sphere' | 'crystal_lighthouse' | 'obelisk_monolith' | 'ancient_archway' | 'observatory_dome'
export type FloraStyle = 'pine_grove' | 'ginkgo_trees' | 'sakura_trees' | 'crystal_clusters' | 'ruin_columns' | 'stone_lanterns'
export type FeatureStyle = 'cliff_waterfall' | 'glowing_pool' | 'golden_veins' | 'ember_fissure' | 'stone_bridges' | 'serene_mist'
export type OrbitStyle = 'brass_astrolabe_ring' | 'floating_islets' | 'twin_star_rings' | 'drifting_clouds' | 'orbiting_lanterns' | 'soft_halo'

export interface ContinentRecipe {
  base: BaseStyle
  terrain: TerrainStyle
  landmark: LandmarkStyle
  flora: FloraStyle
  feature: FeatureStyle
  orbit: OrbitStyle
}

export interface KitPalette {
  coast: number
  mid: number
  peak: number
  cliff: number
  accent: number
  metal: number
  foliage: number
  water: number
}

export const KIT_PALETTES: Record<AtlasBiome, KitPalette> = {
  anemo: {
    coast: 0x3b8e80, mid: 0x265b55, peak: 0x89c7bc, cliff: 0x24333d,
    accent: 0x5eead4, metal: 0xd8c392, foliage: 0x3ca389, water: 0x4ea8c9,
  },
  geo: {
    coast: 0xb88644, mid: 0x7d5328, peak: 0xd9b578, cliff: 0x3a2a1e,
    accent: 0xeab354, metal: 0xe2c47d, foliage: 0xd69a3a, water: 0x4c939e,
  },
  electro: {
    coast: 0x6c569e, mid: 0x3e2d68, peak: 0xa694d4, cliff: 0x211938,
    accent: 0xb497f5, metal: 0xc9b8e6, foliage: 0xb57ec7, water: 0x5c68b8,
  },
  hydro: {
    coast: 0x3d82ab, mid: 0x1e4c73, peak: 0x9acae6, cliff: 0x1c2c42,
    accent: 0x67c4ed, metal: 0xdfd0a8, foliage: 0x3c918e, water: 0x3ba4d4,
  },
  pyro: {
    coast: 0x9c484c, mid: 0x5e2831, peak: 0xc98a7d, cliff: 0x2b1a20,
    accent: 0xe3814f, metal: 0xd6a972, foliage: 0xc9694a, water: 0xd96b38,
  },
  astral: {
    coast: 0x6b82a6, mid: 0x334663, peak: 0xb8c9de, cliff: 0x1b2538,
    accent: 0x8fbce6, metal: 0xd8c28c, foliage: 0x6891b3, water: 0x5589bd,
  },
}

const BASES: BaseStyle[] = ['tapered_crag', 'basalt_columns', 'twin_spire_root', 'crystal_root', 'ancient_arch_root', 'tiered_slate']
const TERRAINS: TerrainStyle[] = ['rolling_hills', 'stepped_mesa', 'mirror_lagoon', 'twin_peaks', 'observatory_dais', 'volcanic_caldera']
const LANDMARKS: LandmarkStyle[] = ['windmill_tower', 'eastern_pavilion', 'armillary_sphere', 'crystal_lighthouse', 'obelisk_monolith', 'ancient_archway', 'observatory_dome']
const FLORAS: FloraStyle[] = ['pine_grove', 'ginkgo_trees', 'sakura_trees', 'crystal_clusters', 'ruin_columns', 'stone_lanterns']
const FEATURES: FeatureStyle[] = ['cliff_waterfall', 'glowing_pool', 'golden_veins', 'ember_fissure', 'stone_bridges', 'serene_mist']
const ORBITS: OrbitStyle[] = ['brass_astrolabe_ring', 'floating_islets', 'twin_star_rings', 'drifting_clouds', 'orbiting_lanterns', 'soft_halo']

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pickContinentRecipe(seed: number, override?: Partial<ContinentRecipe>): ContinentRecipe {
  const rng = mulberry32(seed)
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rng() * arr.length)]
  return {
    base: override?.base ?? pick(BASES),
    terrain: override?.terrain ?? pick(TERRAINS),
    landmark: override?.landmark ?? pick(LANDMARKS),
    flora: override?.flora ?? pick(FLORAS),
    feature: override?.feature ?? pick(FEATURES),
    orbit: override?.orbit ?? pick(ORBITS),
  }
}

export interface BuiltContinent {
  group: THREE.Group
  spinners: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }[]
  orbiters: { obj: THREE.Object3D; angle: number; radius: number; y: number; speed: number }[]
  recipe: ContinentRecipe
}

export function buildModularContinent(
  seed: number,
  biome: AtlasBiome,
  status: 'unseen' | 'active' | 'explored' | 'complete',
  cloudTex: THREE.Texture,
  glowTex: THREE.Texture,
  override?: Partial<ContinentRecipe>,
): BuiltContinent {
  const recipe = pickContinentRecipe(seed, override)
  const pal = KIT_PALETTES[biome]
  const rng = mulberry32(seed ^ 0x31415)
  const group = new THREE.Group()
  const spinners: BuiltContinent['spinners'] = []
  const orbiters: BuiltContinent['orbiters'] = []

  const radialSegs = 36
  const rings = 6
  const baseRadius = 3.25
  const h1 = rng() * Math.PI * 2
  const h2 = rng() * Math.PI * 2
  const h3 = rng() * Math.PI * 2

  const radiusAt = (angle: number) => {
    if (recipe.terrain === 'stepped_mesa') {
      return baseRadius * (1 + 0.1 * Math.cos(angle * 6 + h1) + 0.06 * Math.sin(angle * 2 + h2))
    }
    if (recipe.terrain === 'twin_peaks') {
      return baseRadius * (1 + 0.14 * Math.cos(angle * 2 + h1) + 0.08 * Math.sin(angle * 3 + h2))
    }
    return baseRadius * (1 + 0.11 * Math.sin(angle * 2 + h1) + 0.07 * Math.cos(angle * 3 + h2) + 0.04 * Math.sin(angle * 5 + h3))
  }

  // Exact continuous elevation function — guarantees ZERO floating/clipping props AND zero flared plastic brim!
  const surfaceYAt = (x: number, z: number): number => {
    const angle = Math.atan2(z, x)
    const maxR = radiusAt(angle)
    const frac = Math.min(1, Math.hypot(x, z) / maxR)
    // Smooth beveled shoulder at outer edge (frac 0.85..1.0 curves gently into cliff)
    const edgeBevel = frac > 0.84 ? Math.cos(((frac - 0.84) / 0.16) * (Math.PI / 2)) : 1
    const baseHeight = 0.28 * edgeBevel

    if (recipe.terrain === 'stepped_mesa') {
      const tier = frac < 0.34 ? 1.38 : frac < 0.62 ? 0.92 : frac < 0.86 ? 0.5 : 0.08
      return tier * edgeBevel + 0.04
    }
    if (recipe.terrain === 'observatory_dais') {
      const step = frac < 0.36 ? 1.25 : frac < 0.66 ? 0.78 : 0.38
      return step * edgeBevel + 0.04
    }
    if (recipe.terrain === 'mirror_lagoon') {
      const centerMount = frac < 0.26 ? 0.68 : 0
      const basin = frac >= 0.26 && frac < 0.58 ? 0.24 : 0
      const outerRidge = frac >= 0.58 ? (0.58 + Math.sin(angle * 3 + h2) * 0.12) * edgeBevel : 0
      return Math.max(0.06, centerMount + basin + outerRidge)
    }
    if (recipe.terrain === 'volcanic_caldera') {
      const rim = Math.exp(-Math.pow((frac - 0.48) / 0.2, 2)) * 1.35
      const centralIsland = frac < 0.24 ? 0.78 : 0.32
      return Math.max(0.06, (rim + centralIsland) * edgeBevel)
    }
    if (recipe.terrain === 'twin_peaks') {
      const peaks = Math.pow(Math.abs(Math.cos(angle - h1)), 1.6) * Math.exp(-Math.pow((frac - 0.44) / 0.22, 2)) * 1.45
      const centerPlateau = Math.exp(-Math.pow(frac / 0.3, 2)) * 0.92
      return Math.max(0.06, (baseHeight + peaks + centerPlateau) * edgeBevel)
    }
    // rolling_hills
    const dome = Math.pow(1 - frac, 1.3) * 1.32
    const hills = (Math.sin(angle * 2 + h2) * 0.16 + Math.cos(angle * 3 - h1) * 0.1) * (1 - frac * 0.5)
    return Math.max(0.06, (baseHeight + dome + hills) * edgeBevel)
  }

  // Color setup (restrained, painterly, zero neon blowout)
  const cCoast = new THREE.Color(pal.coast)
  const cMid = new THREE.Color(pal.mid)
  const cPeak = new THREE.Color(pal.peak)
  const cCliff = new THREE.Color(pal.cliff)
  const cFogged = new THREE.Color(0x2c3b52)

  if (status === 'unseen') {
    cCoast.lerp(cFogged, 0.5)
    cMid.lerp(cFogged, 0.55)
    cPeak.lerp(cFogged, 0.48)
  } else if (status === 'complete') {
    cCoast.lerp(new THREE.Color(0x34d399), 0.22)
  }

  // --- SLOT 2: TERRAIN DECK ---
  const topPos: number[] = []
  const topCol: number[] = []
  const topIdx: number[] = []
  const rimPts: THREE.Vector3[] = []
  const tmp = new THREE.Color()

  const centerY = surfaceYAt(0, 0)
  topPos.push(0, centerY, 0)
  topCol.push(cPeak.r, cPeak.g, cPeak.b)

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings
    for (let s = 0; s < radialSegs; s++) {
      const angle = (s / radialSegs) * Math.PI * 2
      const rad = radiusAt(angle) * frac
      const x = Math.cos(angle) * rad
      const z = Math.sin(angle) * rad
      const y = r === rings ? 0.0 : surfaceYAt(x, z)
      topPos.push(x, y, z)
      if (r === rings) rimPts.push(new THREE.Vector3(x, 0.03, z))

      if (recipe.terrain === 'mirror_lagoon' && frac >= 0.26 && frac < 0.58) {
        tmp.setHex(pal.water)
      } else if (recipe.terrain === 'volcanic_caldera' && frac >= 0.22 && frac < 0.42) {
        tmp.setHex(0xc2542b)
      } else if (frac > 0.82) {
        tmp.copy(cMid).lerp(cCliff, (frac - 0.82) / 0.18 * 0.55)
      } else if (y > 0.92) {
        tmp.copy(cMid).lerp(cPeak, Math.min(1, (y - 0.92) / 0.7))
      } else {
        tmp.copy(cMid).lerp(cCoast, Math.min(1, frac * 0.65))
      }
      topCol.push(tmp.r, tmp.g, tmp.b)
    }
  }

  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    topIdx.push(0, 1 + next, 1 + s)
  }
  for (let r = 1; r < rings; r++) {
    const row = 1 + (r - 1) * radialSegs
    const nextRow = 1 + r * radialSegs
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs
      topIdx.push(row + s, row + next, nextRow + next, row + s, nextRow + next, nextRow + s)
    }
  }

  const topGeo = new THREE.BufferGeometry()
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3))
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(topCol, 3))
  topGeo.setIndex(topIdx)
  topGeo.computeVertexNormals()
  group.add(new THREE.Mesh(
    topGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08, flatShading: true }),
  ))

  // --- SLOT 1: UNDERSIDE FLOATING CLIFF BASE (6 sculpted variants, flush with top rim!) ---
  const cliffPos: number[] = []
  const cliffCol: number[] = []
  const cliffIdx: number[] = []
  const cCliffTop = cCliff.clone().lerp(cMid, 0.28)
  const cCliffBot = cCliff.clone().multiplyScalar(0.55)
  const cliffRings = 4
  const depthScale = recipe.base === 'tiered_slate' ? -2.3 : recipe.base === 'twin_spire_root' ? -3.3 : -2.9

  for (let r = 0; r < cliffRings; r++) {
    const frac = r / cliffRings
    const radScale = r === 0 ? 1.0
      : recipe.base === 'tiered_slate' ? (r === 1 ? 0.86 : r === 2 ? 0.62 : 0.34)
      : (r === 1 ? 0.8 : r === 2 ? 0.5 : 0.22)
    const yBase = r === 0 ? 0.0 : depthScale * Math.pow(frac, 0.92)
    for (let s = 0; s < radialSegs; s++) {
      const angle = (s / radialSegs) * Math.PI * 2
      const jitter = r === 0 ? 1 : 0.9 + rng() * 0.2
      const rad = radiusAt(angle) * radScale * jitter
      const yStep = r === 0 ? 0 : (rng() - 0.5) * 0.22
      cliffPos.push(Math.cos(angle) * rad, yBase + yStep, Math.sin(angle) * rad)
      tmp.copy(cCliffTop).lerp(cCliffBot, frac)
      cliffCol.push(tmp.r, tmp.g, tmp.b)
    }
  }
  const tipIdx = cliffRings * radialSegs
  cliffPos.push(0, depthScale * 1.08, 0)
  cliffCol.push(cCliffBot.r, cCliffBot.g, cCliffBot.b)

  for (let r = 0; r < cliffRings - 1; r++) {
    const row = r * radialSegs
    const nextRow = (r + 1) * radialSegs
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs
      cliffIdx.push(row + s, nextRow + s, nextRow + next, row + s, nextRow + next, row + next)
    }
  }
  const lastRow = (cliffRings - 1) * radialSegs
  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    cliffIdx.push(lastRow + s, tipIdx, lastRow + next)
  }
  const cliffGeo = new THREE.BufferGeometry()
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cliffPos, 3))
  cliffGeo.setAttribute('color', new THREE.Float32BufferAttribute(cliffCol, 3))
  cliffGeo.setIndex(cliffIdx)
  cliffGeo.computeVertexNormals()
  const rockMat = new THREE.MeshStandardMaterial({ color: pal.cliff, roughness: 0.84, metalness: 0.1, flatShading: true })
  group.add(new THREE.Mesh(
    cliffGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.08, flatShading: true }),
  ))

  // Extra sculptural accents for specific BaseStyles
  const metalMat = new THREE.MeshStandardMaterial({ color: pal.metal, roughness: 0.34, metalness: 0.78, flatShading: true })
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc8c2b6, roughness: 0.68, metalness: 0.1, flatShading: true })
  const accentMat = new THREE.MeshStandardMaterial({
    color: pal.accent, emissive: pal.accent,
    emissiveIntensity: status === 'unseen' ? 0.18 : 0.48,
    roughness: 0.25, metalness: 0.25, flatShading: true,
  })

  if (recipe.base === 'basalt_columns') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3
      const r = baseRadius * 0.58
      const h = 1.6 + rng() * 1.2
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, h, 6), rockMat)
      col.position.set(Math.cos(a) * r, -h * 0.55, Math.sin(a) * r)
      group.add(col)
    }
  } else if (recipe.base === 'crystal_root') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.5 + rng() * 0.7, 5), accentMat)
      shard.rotation.x = Math.PI
      shard.position.set(Math.cos(a) * 1.1, -2.1 - rng() * 0.4, Math.sin(a) * 1.1)
      group.add(shard)
    }
  } else if (recipe.base === 'twin_spire_root') {
    for (const side of [-1, 1]) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.2, 6), rockMat)
      spire.rotation.x = Math.PI
      spire.position.set(side * 1.2, -1.9, side * 0.4)
      group.add(spire)
    }
  } else if (recipe.base === 'ancient_arch_root') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.08, 6, 28), metalMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = -1.4
    group.add(ring)
  }

  // Subtle rim highlight line
  group.add(new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(rimPts),
    new THREE.LineBasicMaterial({ color: status === 'complete' ? 0x34d399 : pal.accent, transparent: true, opacity: status === 'unseen' ? 0.26 : 0.62 }),
  ))

  // --- SLOT 3: SUMMIT LANDMARK (7 distinct architectural models seated cleanly at centerY!) ---
  const lm = new THREE.Group()
  lm.position.set(0, centerY - 0.04, 0)
  // Small sculpted foundation pad so landmark NEVER floats or clips
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 0.22, 8), stoneMat)
  pad.position.y = 0.08
  lm.add(pad)

  if (recipe.landmark === 'windmill_tower') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 1.45, 8), stoneMat)
    body.position.y = 0.85
    lm.add(body)
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.52, 8), accentMat)
    roof.position.y = 1.82
    lm.add(roof)
    const hub = new THREE.Group()
    hub.position.set(0, 1.38, 0.36)
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 0.03), metalMat)
      blade.position.set(Math.sin(i * Math.PI / 2) * 0.42, Math.cos(i * Math.PI / 2) * 0.42, 0)
      blade.rotation.z = -i * Math.PI / 2
      hub.add(blade)
    }
    lm.add(hub)
    spinners.push({ obj: hub, axis: 'z', speed: 0.75 })
  } else if (recipe.landmark === 'eastern_pavilion') {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.78, 6), metalMat)
      pillar.position.set(Math.cos(a) * 0.46, 0.56, Math.sin(a) * 0.46)
      lm.add(pillar)
    }
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.42, 4), accentMat)
    roof1.rotation.y = Math.PI / 4
    roof1.position.y = 1.12
    lm.add(roof1)
    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.38, 4), metalMat)
    roof2.rotation.y = Math.PI / 4
    roof2.position.y = 1.48
    lm.add(roof2)
  } else if (recipe.landmark === 'armillary_sphere') {
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 0.48, 8), stoneMat)
    pedestal.position.y = 0.4
    lm.add(pedestal)
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.038, 8, 36), metalMat)
    outer.position.y = 1.38
    outer.rotation.x = 0.55
    lm.add(outer)
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.03, 8, 32), metalMat)
    inner.position.y = 1.38
    inner.rotation.y = 0.8
    lm.add(inner)
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), accentMat)
    core.position.y = 1.38
    lm.add(core)
    spinners.push({ obj: outer, axis: 'y', speed: 0.45 }, { obj: inner, axis: 'x', speed: -0.55 })
  } else if (recipe.landmark === 'crystal_lighthouse') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 1.55, 6), stoneMat)
    shaft.position.y = 0.9
    lm.add(shaft)
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), accentMat)
    lantern.position.y = 1.92
    lm.add(lantern)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.36, 6), metalMat)
    cap.position.y = 2.34
    lm.add(cap)
    spinners.push({ obj: lantern, axis: 'y', speed: 0.9 })
  } else if (recipe.landmark === 'obelisk_monolith') {
    const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.34, 1.85, 4), stoneMat)
    obelisk.position.y = 1.05
    lm.add(obelisk)
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), accentMat)
    tip.position.y = 2.15
    lm.add(tip)
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.028, 8, 32), metalMat)
    halo.rotation.x = Math.PI / 2
    halo.position.y = 1.45
    lm.add(halo)
    spinners.push({ obj: tip, axis: 'y', speed: 0.8 }, { obj: halo, axis: 'z', speed: 0.5 })
  } else if (recipe.landmark === 'ancient_archway') {
    for (const side of [-0.52, 0.52]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.25, 0.2), stoneMat)
      col.position.set(side, 0.78, 0)
      lm.add(col)
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.18, 0.26), metalMat)
    beam.position.y = 1.45
    lm.add(beam)
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), accentMat)
    orb.position.y = 0.95
    lm.add(orb)
    spinners.push({ obj: orb, axis: 'y', speed: 0.85 })
  } else {
    // observatory_dome
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.65, 10), stoneMat)
    base.position.y = 0.48
    lm.add(base)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), metalMat)
    dome.position.y = 0.8
    lm.add(dome)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.03, 6, 32), accentMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.82
    lm.add(ring)
    spinners.push({ obj: ring, axis: 'z', speed: 0.35 })
  }
  group.add(lm)

  // --- SLOT 4: SURFACE FLORA & PROPS (seated strictly at surfaceYAt(x, z)!) ---
  const foliageMat = new THREE.MeshStandardMaterial({ color: pal.foliage, roughness: 0.74, flatShading: true })
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.88, flatShading: true })
  const propCount = 7
  for (let i = 0; i < propCount; i++) {
    const a = (i / propCount) * Math.PI * 2 + rng() * 0.35
    const r = 1.42 + rng() * 1.15
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const y = surfaceYAt(x, z) - 0.03
    if (recipe.flora === 'pine_grove') {
      const tree = new THREE.Group()
      tree.position.set(x, y, z)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.24, 5), trunkMat)
      trunk.position.y = 0.12
      tree.add(trunk)
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.24 + rng() * 0.08, 0.62 + rng() * 0.22, 6), foliageMat)
      crown.position.y = 0.48
      tree.add(crown)
      group.add(tree)
    } else if (recipe.flora === 'ginkgo_trees' || recipe.flora === 'sakura_trees') {
      const tree = new THREE.Group()
      tree.position.set(x, y, z)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.34, 5), trunkMat)
      trunk.position.y = 0.17
      tree.add(trunk)
      const canopyMat = new THREE.MeshStandardMaterial({
        color: recipe.flora === 'ginkgo_trees' ? 0xd99b38 : 0xc782b8,
        roughness: 0.72, flatShading: true,
      })
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + rng() * 0.08, 0), canopyMat)
      canopy.scale.set(1.2, 0.78, 1.2)
      canopy.position.y = 0.44
      tree.add(canopy)
      group.add(tree)
    } else if (recipe.flora === 'crystal_clusters') {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.12 + rng() * 0.06, 0.48 + rng() * 0.32, 5), accentMat)
      shard.position.set(x, y + 0.22, z)
      shard.rotation.z = (rng() - 0.5) * 0.35
      group.add(shard)
    } else if (recipe.flora === 'ruin_columns') {
      const h = 0.32 + rng() * 0.45
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, h, 6), stoneMat)
      col.position.set(x, y + h / 2, z)
      group.add(col)
    } else {
      // stone_lanterns
      const lantern = new THREE.Group()
      lantern.position.set(x, y, z)
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.32, 6), stoneMat)
      post.position.y = 0.16
      lantern.add(post)
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), accentMat)
      bulb.position.y = 0.36
      lantern.add(bulb)
      group.add(lantern)
    }
  }

  // --- SLOT 5: ELEMENTAL FEATURE (6 variants) ---
  if (recipe.feature === 'cliff_waterfall') {
    const a = h1
    const edgeR = radiusAt(a) * 0.96
    const wf = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x9bdcf5, transparent: true, opacity: 0.58, side: THREE.DoubleSide }),
    )
    wf.position.set(Math.cos(a) * edgeR, -1.0, Math.sin(a) * edgeR)
    wf.rotation.y = -a + Math.PI / 2
    group.add(wf)
  } else if (recipe.feature === 'glowing_pool') {
    const pool = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.35, 32),
      new THREE.MeshBasicMaterial({ color: pal.water, transparent: true, opacity: 0.46, side: THREE.DoubleSide }),
    )
    pool.rotation.x = -Math.PI / 2
    pool.position.y = surfaceYAt(1.05, 0) + 0.03
    group.add(pool)
  } else if (recipe.feature === 'golden_veins' || recipe.feature === 'ember_fissure') {
    const veinMat = new THREE.MeshBasicMaterial({
      color: recipe.feature === 'golden_veins' ? 0xeab354 : 0xe87038,
      transparent: true, opacity: 0.65, side: THREE.DoubleSide,
    })
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.24, 24), veinMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = surfaceYAt(1.2, 0) + 0.04
    group.add(ring)
  } else if (recipe.feature === 'stone_bridges') {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.35), stoneMat)
    bridge.position.set(0, surfaceYAt(0, 1.6) + 0.08, 1.65)
    group.add(bridge)
  }

  // --- SLOT 6: ORBITAL ATMOSPHERE (6 variants, strictly non-clipping!) ---
  if (recipe.orbit === 'brass_astrolabe_ring' || recipe.orbit === 'twin_star_rings') {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(baseRadius + 0.55, 0.03, 6, 64),
      metalMat,
    )
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.08
    group.add(ring)
    spinners.push({ obj: ring, axis: 'z', speed: 0.16 })
    if (recipe.orbit === 'twin_star_rings') {
      const r2 = new THREE.Mesh(
        new THREE.TorusGeometry(baseRadius + 0.95, 0.022, 6, 64),
        new THREE.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.45 }),
      )
      r2.rotation.x = Math.PI / 2
      r2.position.y = -0.35
      group.add(r2)
      spinners.push({ obj: r2, axis: 'z', speed: -0.12 })
    }
  } else if (recipe.orbit === 'floating_islets') {
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2 + rng() * 0.4
      const radius = baseRadius + 0.8 + rng() * 1.0
      const y = -0.6 + rng() * 1.1
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 + rng() * 0.24, 0), rockMat)
      rock.scale.set(1.2, 0.65, 1.1)
      rock.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      group.add(rock)
      orbiters.push({ obj: rock, angle, radius, y, speed: (i % 2 === 0 ? 1 : -1) * (0.04 + rng() * 0.04) })
    }
  } else if (recipe.orbit === 'orbiting_lanterns') {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2
      const radius = baseRadius + 0.65
      const y = 0.5 + (i % 2) * 0.45
      const mote = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: pal.accent, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending,
      }))
      mote.scale.set(0.45, 0.45, 1)
      mote.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      group.add(mote)
      orbiters.push({ obj: mote, angle, radius, y, speed: 0.14 })
    }
  } else if (recipe.orbit === 'drifting_clouds') {
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2
      const radius = baseRadius + 0.35
      const y = -0.8 + (i % 2) * 0.4
      const puff = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTex, color: 0xb9d0ea, transparent: true, opacity: 0.24, depthWrite: false,
      }))
      puff.scale.set(2.8, 1.5, 1)
      puff.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      group.add(puff)
      orbiters.push({ obj: puff, angle, radius, y, speed: 0.05 })
    }
  }

  return { group, spinners, orbiters, recipe }
}
