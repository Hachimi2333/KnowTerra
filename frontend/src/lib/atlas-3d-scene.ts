import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { AtlasBiome } from './atlas-biomes'

export type Atlas3DStatus = 'unseen' | 'active' | 'explored' | 'complete'

export interface Atlas3DSiteInput {
  id: string
  title: string
  terrain: boolean
  biome: AtlasBiome
  status: Atlas3DStatus
  next: boolean
  weakCount: number
  percent: number
  countText: string
  guide?: string
  x: number
  z: number
}

export interface Atlas3DEdgeInput {
  id: string
  source: string
  target: string
  recommended: boolean
}

export interface ProjectedLabel {
  id: string
  x: number
  y: number
  scale: number
  visible: boolean
  spotlight: 'focus' | 'neighbor' | 'dimmed' | null
}

interface Biome3DPalette {
  coast: number
  mid: number
  peak: number
  cliff: number
  emissive: number
  skyA: number
  skyB: number
  cloudA: number
  cloudB: number
}

const BIOME_PALETTES: Record<AtlasBiome, Biome3DPalette> = {
  anemo: {
    coast: 0x34d399, mid: 0x15625d, peak: 0xb2f5ea, cliff: 0x0f2b33,
    emissive: 0x5eead4, skyA: 0x05141c, skyB: 0x114b4d, cloudA: 0x0d3840, cloudB: 0x2dd4bf,
  },
  geo: {
    coast: 0xf59e0b, mid: 0x8a4b16, peak: 0xfef08a, cliff: 0x2d1b0e,
    emissive: 0xfbbf24, skyA: 0x120b06, skyB: 0x4d280b, cloudA: 0x361e0c, cloudB: 0xf59e0b,
  },
  electro: {
    coast: 0xa78bfa, mid: 0x43207c, peak: 0xf3e8ff, cliff: 0x1c1036,
    emissive: 0xc084fc, skyA: 0x0a0618, skyB: 0x331466, cloudA: 0x24124a, cloudB: 0xa855f7,
  },
  hydro: {
    coast: 0x38bdf8, mid: 0x114a7d, peak: 0xe0f2fe, cliff: 0x0b213b,
    emissive: 0x7dd3fc, skyA: 0x040e1c, skyB: 0x0d3b66, cloudA: 0x0b2c4d, cloudB: 0x38bdf8,
  },
  pyro: {
    coast: 0xfb7185, mid: 0x7a1f31, peak: 0xffedd5, cliff: 0x2b0e16,
    emissive: 0xfb923c, skyA: 0x14070b, skyB: 0x521222, cloudA: 0x3b0f1b, cloudB: 0xf97316,
  },
  astral: {
    coast: 0x93c5fd, mid: 0x283c5e, peak: 0xf1f5f9, cliff: 0x111a2e,
    emissive: 0xbae6fd, skyA: 0x050b18, skyB: 0x162a4a, cloudA: 0x11223d, cloudB: 0x60a5fa,
  },
}

const NEBULA_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const NEBULA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uAccent;
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec3(0.13, -0.09, 0.17);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float band = exp(-abs(d.y * 2.2 + sin(d.x * 2.4 + d.z * 1.8) * 0.35) * 2.1);
    float n1 = fbm(d * 3.2 + vec3(uTime * 0.012, 0.0, -uTime * 0.008));
    float n2 = fbm(d * 6.5 - vec3(0.0, uTime * 0.01, uTime * 0.015));
    float nebula = smoothstep(0.32, 0.82, n1 * 0.68 + n2 * 0.32) * (0.35 + band * 0.95);
    float core = smoothstep(0.58, 0.92, n1 * n2 * 1.7) * band;

    vec3 col = mix(uColorA, uColorB, nebula * 0.85);
    col += uAccent * core * 0.55;
    col += uColorB * smoothstep(-0.35, 0.25, -d.y) * 0.25;
    gl_FragColor = vec4(col, 1.0);
  }
`

const CLOUD_SEA_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const CLOUD_SEA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCloudA;
  uniform vec3 uCloudB;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash2(i);
    float b = hash2(i + vec2(1.0, 0.0));
    float c = hash2(i + vec2(0.0, 1.0));
    float d = hash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 pos = vWorldPos.xz;
    float dist = length(pos);
    float radialFade = 1.0 - smoothstep(26.0, 82.0, dist);
    if (radialFade <= 0.001) discard;

    vec2 flow = pos * 0.055 + vec2(uTime * 0.018, -uTime * 0.011);
    float c1 = fbm2(flow);
    float c2 = fbm2(pos * 0.11 - vec2(uTime * 0.012, uTime * 0.016) + c1 * 1.4);
    float clouds = smoothstep(0.28, 0.84, c1 * 0.55 + c2 * 0.45);

    // Subtle luminous cartography wave rings embedded in the cloud sea
    float ringWave = smoothstep(0.96, 1.0, cos(dist * 0.72 - uTime * 0.35)) * 0.18 * (1.0 - smoothstep(8.0, 48.0, dist));

    vec3 col = mix(uCloudA, uCloudB, clouds * 0.65 + ringWave);
    float alpha = (clouds * 0.48 + ringWave * 0.45) * radialFade;
    gl_FragColor = vec4(col, alpha);
  }
`

function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  }
  return h >>> 0
}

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

function createSoftGlowTexture(size = 128, inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.35)'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, inner)
  grad.addColorStop(0.36, mid)
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function buildSculptedBiomeTerrain(
  biome: AtlasBiome,
  seed: number,
  palette: Biome3DPalette,
  status: Atlas3DStatus,
): {
  topGeo: THREE.BufferGeometry
  cliffGeo: THREE.BufferGeometry
  rimPoints: THREE.Vector3[]
  summitY: number
} {
  const rng = mulberry32(seed)
  const radialSegs = 40
  const rings = 7
  const baseRadius = 3.55
  const h1 = rng() * Math.PI * 2
  const h2 = rng() * Math.PI * 2
  const h3 = rng() * Math.PI * 2

  const radiusAt = (angle: number) => {
    if (biome === 'electro') {
      // Jagged archipelago lobes
      return baseRadius * (1 + 0.22 * Math.sin(angle * 3 + h1) + 0.12 * Math.cos(angle * 5 + h2))
    }
    if (biome === 'geo') {
      // Angular hexagonal plateau feel
      return baseRadius * (1 + 0.14 * Math.cos(angle * 6 + h1) + 0.08 * Math.sin(angle * 2 + h2))
    }
    if (biome === 'hydro') {
      // Sweeping crescent/atoll bay
      return baseRadius * (1.04 + 0.15 * Math.sin(angle * 2 + h1) + 0.06 * Math.cos(angle * 4 + h2))
    }
    return baseRadius * (1 + 0.15 * Math.sin(angle * 2 + h1) + 0.1 * Math.cos(angle * 3 + h2) + 0.05 * Math.sin(angle * 5 + h3))
  }

  const elevationAt = (frac: number, angle: number, noiseJitter: number): number => {
    if (frac >= 0.99) return 0.04
    const baseDome = Math.pow(1 - frac, 1.2)
    if (biome === 'geo') {
      // Stepped Liyue-like terraces
      const raw = baseDome * 1.9 + 0.15 * Math.sin(angle * 3 + h2)
      return Math.max(0.12, Math.floor(raw * 3.4) / 3.4 + 0.18)
    }
    if (biome === 'pyro') {
      // Dramatic caldera crater rim + depressed glowing center
      const rim = Math.exp(-Math.pow((frac - 0.36) / 0.22, 2)) * 2.05
      const centerDip = frac < 0.25 ? 0.32 : 0
      return Math.max(0.12, rim + centerDip + baseDome * 0.45 + noiseJitter * 0.18)
    }
    if (biome === 'hydro') {
      // Outer lagoon ridge + serene sunken mirror basin in the middle
      const rim = Math.exp(-Math.pow((frac - 0.62) / 0.24, 2)) * 1.15
      const centerPool = frac < 0.44 ? 0.22 : 0
      return Math.max(0.1, rim + centerPool + noiseJitter * 0.08)
    }
    if (biome === 'electro') {
      // Twin jagged crystal peaks separated by a ridge
      const twin = Math.pow(Math.abs(Math.sin(angle + h1)), 1.5) * Math.exp(-Math.pow((frac - 0.32) / 0.28, 2)) * 2.2
      return Math.max(0.12, baseDome * 1.1 + twin + noiseJitter * 0.22)
    }
    if (biome === 'astral') {
      // Stepped circular observatory dais
      const step = frac < 0.32 ? 1.45 : frac < 0.6 ? 0.9 : frac < 0.85 ? 0.45 : 0.14
      return step + noiseJitter * 0.04
    }
    // anemo: rolling lush hills & cliffside plateau
    const hills = Math.sin(angle * 3 + h2) * 0.28 + Math.cos(angle * 2 - h1) * 0.22
    return Math.max(0.12, baseDome * 1.85 + hills * (1 - frac * 0.6) + noiseJitter * 0.12)
  }

  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []

  const cCoast = new THREE.Color(palette.coast)
  const cMid = new THREE.Color(palette.mid)
  const cPeak = new THREE.Color(palette.peak)
  const cFogged = new THREE.Color(0x2a3b55)

  if (status === 'unseen') {
    cCoast.lerp(cFogged, 0.45)
    cMid.lerp(cFogged, 0.52)
    cPeak.lerp(cFogged, 0.42)
  } else if (status === 'complete') {
    cCoast.lerp(new THREE.Color(0x34d399), 0.28)
    cPeak.lerp(new THREE.Color(0xffffff), 0.22)
  }

  const centerY = elevationAt(0, 0, 0)
  positions.push(0, centerY, 0)
  const centerColor = biome === 'pyro' ? new THREE.Color(0xfb923c) : biome === 'hydro' ? new THREE.Color(0x38bdf8) : cPeak
  colors.push(centerColor.r, centerColor.g, centerColor.b)

  const rimPoints: THREE.Vector3[] = []
  const tmpColor = new THREE.Color()
  let maxSummit = centerY

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings
    for (let s = 0; s < radialSegs; s++) {
      const angle = (s / radialSegs) * Math.PI * 2
      const maxR = radiusAt(angle)
      const rad = maxR * frac
      const x = Math.cos(angle) * rad
      const z = Math.sin(angle) * rad
      const y = elevationAt(frac, angle, rng() - 0.5)
      if (y > maxSummit) maxSummit = y

      positions.push(x, y, z)
      if (r === rings) rimPoints.push(new THREE.Vector3(x, 0.1, z))

      if (biome === 'pyro' && frac < 0.28) {
        tmpColor.setHex(0xf97316).lerp(cMid, frac / 0.28)
      } else if (biome === 'hydro' && frac < 0.44) {
        tmpColor.setHex(0x38bdf8).lerp(cCoast, frac / 0.44)
      } else if (frac > 0.8) {
        tmpColor.copy(cMid).lerp(cCoast, (frac - 0.8) / 0.2)
      } else if (y > 1.05) {
        tmpColor.copy(cMid).lerp(cPeak, Math.min(1, (y - 1.05) / 1.0))
      } else {
        tmpColor.copy(cMid)
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b)
    }
  }

  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    indices.push(0, 1 + next, 1 + s)
  }
  for (let r = 1; r < rings; r++) {
    const rowStart = 1 + (r - 1) * radialSegs
    const nextRowStart = 1 + r * radialSegs
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs
      const a = rowStart + s
      const b = rowStart + next
      const c = nextRowStart + s
      const d = nextRowStart + next
      indices.push(a, b, d, a, d, c)
    }
  }

  const topGeo = new THREE.BufferGeometry()
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  topGeo.setIndex(indices)
  topGeo.computeVertexNormals()

  // Deep sculpted floating cliff underside
  const cliffPos: number[] = []
  const cliffColors: number[] = []
  const cliffIndices: number[] = []
  const cCliffTop = new THREE.Color(palette.cliff).lerp(cMid, 0.35)
  const cCliffBot = new THREE.Color(palette.cliff).multiplyScalar(0.5)
  const cliffRings = 4
  const tipDepth = -3.4 - rng() * 0.7

  for (let r = 0; r < cliffRings; r++) {
    const frac = r / cliffRings
    const scale = r === 0 ? 1 : r === 1 ? 0.78 : r === 2 ? 0.48 : 0.22
    const depth = r === 0 ? 0.04 : r === 1 ? tipDepth * 0.32 : r === 2 ? tipDepth * 0.65 : tipDepth * 0.88
    for (let s = 0; s < radialSegs; s++) {
      const angle = (s / radialSegs) * Math.PI * 2
      const jitter = r === 0 ? 1 : 0.84 + rng() * 0.32
      const rad = radiusAt(angle) * scale * jitter
      const yJitter = r === 0 ? 0 : (rng() - 0.5) * 0.35
      cliffPos.push(Math.cos(angle) * rad, depth + yJitter, Math.sin(angle) * rad)
      tmpColor.copy(cCliffTop).lerp(cCliffBot, frac)
      cliffColors.push(tmpColor.r, tmpColor.g, tmpColor.b)
    }
  }
  const tipIdx = cliffRings * radialSegs
  cliffPos.push(0, tipDepth, 0)
  cliffColors.push(cCliffBot.r, cCliffBot.g, cCliffBot.b)

  for (let r = 0; r < cliffRings - 1; r++) {
    const rowStart = r * radialSegs
    const nextRowStart = (r + 1) * radialSegs
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs
      const a = rowStart + s
      const b = rowStart + next
      const c = nextRowStart + s
      const d = nextRowStart + next
      cliffIndices.push(a, c, d, a, d, b)
    }
  }
  const lastRow = (cliffRings - 1) * radialSegs
  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    cliffIndices.push(lastRow + s, tipIdx, lastRow + next)
  }

  const cliffGeo = new THREE.BufferGeometry()
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cliffPos, 3))
  cliffGeo.setAttribute('color', new THREE.Float32BufferAttribute(cliffColors, 3))
  cliffGeo.setIndex(cliffIndices)
  cliffGeo.computeVertexNormals()

  return { topGeo, cliffGeo, rimPoints, summitY: Math.max(centerY, maxSummit * 0.72) }
}

function buildBiomeDetailsAndLandmarks(
  biome: AtlasBiome,
  seed: number,
  palette: Biome3DPalette,
  status: Atlas3DStatus,
): {
  group: THREE.Group
  spinner?: THREE.Object3D
  spinner2?: THREE.Object3D
  orbiters: { mesh: THREE.Object3D; angle: number; radius: number; y: number; speed: number }[]
} {
  const rng = mulberry32(seed ^ 0x51a7)
  const group = new THREE.Group()
  const orbiters: { mesh: THREE.Object3D; angle: number; radius: number; y: number; speed: number }[] = []

  const glowIntensity = status === 'unseen' ? 0.55 : status === 'complete' ? 1.85 : 1.25
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: palette.peak,
    emissive: palette.emissive,
    emissiveIntensity: glowIntensity,
    roughness: 0.12,
    metalness: 0.25,
    transmission: 0.35,
    transparent: true,
    opacity: 0.95,
    flatShading: true,
  })
  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.coast,
    emissive: palette.emissive,
    emissiveIntensity: glowIntensity * 0.45,
    roughness: 0.28,
    metalness: 0.72,
    flatShading: true,
  })
  const rockMat = new THREE.MeshStandardMaterial({
    color: palette.cliff,
    roughness: 0.85,
    metalness: 0.1,
    flatShading: true,
  })

  // Satellite floating mini-islets & rocky fragments around every continent (fills negative space!)
  const satCount = 9
  for (let i = 0; i < satCount; i++) {
    const angle = (i / satCount) * Math.PI * 2 + rng() * 0.4
    const radius = 3.9 + rng() * 1.45
    const y = -0.75 + rng() * 1.4
    const sz = 0.22 + rng() * 0.34
    const islet = new THREE.Group()
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0), rockMat)
    rock.scale.set(1.2, 0.65 + rng() * 0.5, 1.1)
    islet.add(rock)
    if (i % 3 === 0) {
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(sz * 0.45, 0), crystalMat)
      cap.position.y = sz * 0.72
      islet.add(cap)
    }
    islet.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
    group.add(islet)
    orbiters.push({ mesh: islet, angle, radius, y, speed: (i % 2 === 0 ? 1 : -1) * (0.04 + rng() * 0.05) })
  }

  // Biome-specific sculpted landmarks & surface flora/architecture
  if (biome === 'anemo') {
    // Low-poly emerald pine clusters around slopes
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.65, flatShading: true })
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rng() * 0.3
      const rad = 1.45 + rng() * 1.25
      const tree = new THREE.Mesh(new THREE.ConeGeometry(0.22 + rng() * 0.12, 0.68 + rng() * 0.35, 5), treeMat)
      tree.position.set(Math.cos(a) * rad, 0.75 + rng() * 0.35, Math.sin(a) * rad)
      group.add(tree)
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.9, 6), metalMat)
    spire.position.y = 2.05
    group.add(spire)
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 10, 40), crystalMat)
    r1.position.y = 2.2
    r1.rotation.x = Math.PI * 0.4
    group.add(r1)
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 8, 32), crystalMat)
    r2.position.y = 2.45
    r2.rotation.x = Math.PI * 0.28
    group.add(r2)
    return { group, spinner: r1, spinner2: r2, orbiters }
  }

  if (biome === 'geo') {
    // Stepped golden basalt columns + floating amber monolith
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      const rad = 0.85 + rng() * 1.5
      const h = 0.85 + rng() * 1.25
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, h, 6), metalMat)
      col.position.set(Math.cos(a) * rad, 0.9 + h * 0.35, Math.sin(a) * rad)
      group.add(col)
    }
    const monolith = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), crystalMat)
    monolith.scale.set(0.8, 1.55, 0.8)
    monolith.position.y = 2.65
    group.add(monolith)
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.035, 8, 36), metalMat)
    halo.position.y = 2.45
    halo.rotation.x = Math.PI / 2
    group.add(halo)
    return { group, spinner: monolith, spinner2: halo, orbiters }
  }

  if (biome === 'electro') {
    // Dramatic cluster of glowing violet crystal spires + tilted electro arc ring
    const spires = [
      [0, 1.85, 0, 0.28, 2.2, 0.05],
      [-0.75, 1.35, 0.42, 0.22, 1.55, -0.28],
      [0.72, 1.45, -0.38, 0.24, 1.75, 0.3],
      [-0.35, 1.1, -0.85, 0.18, 1.2, -0.18],
      [0.52, 1.05, 0.78, 0.19, 1.3, 0.24],
    ]
    for (const [x, y, z, r, h, tilt] of spires) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), crystalMat)
      s.position.set(x, y, z)
      s.rotation.z = tilt
      group.add(s)
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.04, 8, 40), crystalMat)
    ring.position.y = 2.1
    ring.rotation.set(0.58, 0.25, 0.35)
    group.add(ring)
    return { group, spinner: ring, orbiters }
  }

  if (biome === 'hydro') {
    // Glowing mirror lagoon disc + fountain crystal prism + concentric water rings
    const mirror = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48, side: THREE.DoubleSide }),
    )
    mirror.rotation.x = -Math.PI / 2
    mirror.position.y = 0.42
    group.add(mirror)
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), crystalMat)
    prism.scale.set(0.7, 1.65, 0.7)
    prism.position.y = 1.95
    group.add(prism)
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.038, 8, 40), crystalMat)
    r1.rotation.x = Math.PI / 2
    r1.position.y = 0.85
    group.add(r1)
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.03, 8, 32), metalMat)
    r2.rotation.x = Math.PI / 2
    r2.position.y = 1.45
    group.add(r2)
    return { group, spinner: prism, spinner2: r2, orbiters }
  }

  if (biome === 'pyro') {
    // Glowing caldera magma core + levitating solar ember + obsidian rim shards
    const magma = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 24),
      new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85 }),
    )
    magma.rotation.x = -Math.PI / 2
    magma.position.y = 0.55
    group.add(magma)
    const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), crystalMat)
    ember.position.y = 2.25
    group.add(ember)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 8, 36), crystalMat)
    ring.position.y = 2.25
    ring.rotation.set(0.65, 0.3, 0)
    group.add(ring)
    return { group, spinner: ember, spinner2: ring, orbiters }
  }

  // astral: grand 3-axis armillary astrolabe observatory
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), crystalMat)
  core.position.y = 2.35
  group.add(core)
  const outer = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.042, 10, 44), metalMat)
  outer.position.y = 2.35
  outer.rotation.x = 0.55
  group.add(outer)
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.032, 8, 36), crystalMat)
  inner.position.y = 2.35
  inner.rotation.y = 0.85
  group.add(inner)
  return { group, spinner: outer, spinner2: inner, orbiters }
}

interface SiteObjectRecord {
  input: Atlas3DSiteInput
  root: THREE.Group
  visualGroup: THREE.Group
  hitMesh: THREE.Mesh
  spinner?: THREE.Object3D
  spinner2?: THREE.Object3D
  orbiters: { mesh: THREE.Object3D; angle: number; radius: number; y: number; speed: number }[]
  fogGroup?: THREE.Group
  beacon?: THREE.Mesh
  phase: number
  labelOffsetY: number
  currentLift: number
  riseDelay: number
}

interface EdgeObjectRecord {
  input: Atlas3DEdgeInput
  curve: THREE.QuadraticBezierCurve3
  tubeMat: THREE.MeshBasicMaterial
  orbs: { mesh: THREE.Mesh; offset: number }[]
  baseOpacity: number
  currentOpacity: number
}

export class Atlas3DEngine {
  private container: HTMLElement
  private renderer: THREE.WebGLRenderer
  private composer: EffectComposer
  private bloomPass: UnrealBloomPass
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private glowTex: THREE.CanvasTexture
  private cloudTex: THREE.CanvasTexture

  private nebulaMat: THREE.ShaderMaterial
  private cloudSeaMat: THREE.ShaderMaterial
  private sitesGroup = new THREE.Group()
  private edgesGroup = new THREE.Group()
  private stardustPoints: THREE.Points | null = null
  private deepStars: THREE.Points | null = null
  private centerLight: THREE.PointLight

  private siteRecords = new Map<string, SiteObjectRecord>()
  private edgeRecords: EdgeObjectRecord[] = []
  private hitMeshes: THREE.Mesh[] = []

  // Camera smooth damped state
  private panTarget = new THREE.Vector3(0, 0, 0)
  private panCurrent = new THREE.Vector3(0, 0, 0)
  private distanceTarget = 22
  private distanceCurrent = 22
  private azimuthTarget = 0
  private azimuthCurrent = 0
  private polarTarget = 0.84
  private polarCurrent = 0.84
  private defaultPan = new THREE.Vector3(0, 0, 0)
  private defaultDistance = 22

  // Biome shader uniforms lerp targets
  private skyACurrent = new THREE.Color(0x050b18)
  private skyATarget = new THREE.Color(0x050b18)
  private skyBCurrent = new THREE.Color(0x162a4a)
  private skyBTarget = new THREE.Color(0x162a4a)
  private accentCurrent = new THREE.Color(0xbae6fd)
  private accentTarget = new THREE.Color(0xbae6fd)
  private cloudACurrent = new THREE.Color(0x11223d)
  private cloudATarget = new THREE.Color(0x11223d)
  private cloudBCurrent = new THREE.Color(0x60a5fa)
  private cloudBTarget = new THREE.Color(0x60a5fa)

  // Interaction & bidirectional hover
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2(-99, -99)
  private rayHoverId: string | null = null
  private externalHoverId: string | null = null
  private activeHoverId: string | null = null
  private connectedIds = new Set<string>()
  private connectedEdgeIds = new Set<string>()

  private dragging: 'pan' | 'orbit' | null = null
  private dragStartX = 0
  private dragStartY = 0
  private lastX = 0
  private lastY = 0
  private movedDistance = 0
  private transitioning = false
  private worldEnterTime = 0

  private rafId = 0
  private clock = new THREE.Clock()
  private disposed = false
  private reducedMotion = false
  private resizeObserver: ResizeObserver

  private onSelectSite: (id: string) => void
  private onProjectLabels: (labels: ProjectedLabel[]) => void

  constructor(
    container: HTMLElement,
    onSelectSite: (id: string) => void,
    onProjectLabels: (labels: ProjectedLabel[]) => void,
  ) {
    this.container = container
    this.onSelectSite = onSelectSite
    this.onProjectLabels = onProjectLabels
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.FogExp2(0x060b16, 0.0082)

    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 320)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    container.appendChild(this.renderer.domElement)

    // Cinematic Post-Processing (UnrealBloomPass)
    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.58, 0.55, 0.46)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(new OutputPass())

    this.glowTex = createSoftGlowTexture(128, 'rgba(255,255,255,1)', 'rgba(205,235,255,0.38)')
    this.cloudTex = createSoftGlowTexture(128, 'rgba(220,236,255,0.68)', 'rgba(148,184,228,0.22)')

    // Lighting
    this.scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x0e182d, 1.05))
    const keyLight = new THREE.DirectionalLight(0xfff3db, 1.65)
    keyLight.position.set(16, 26, 15)
    this.scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.95)
    rimLight.position.set(-18, 12, -16)
    this.scene.add(rimLight)
    this.centerLight = new THREE.PointLight(0x7dd3fc, 1.8, 56, 1.3)
    this.centerLight.position.set(0, 6, 0)
    this.scene.add(this.centerLight)

    // 1. Procedural GLSL 360° Volumetric Nebula Skybox
    this.nebulaMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: this.skyACurrent.clone() },
        uColorB: { value: this.skyBCurrent.clone() },
        uAccent: { value: this.accentCurrent.clone() },
      },
    })
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(165, 48, 32), this.nebulaMat))

    // 2. Animated GLSL Cloud Sea / Astral Ocean Plane beneath the floating continents
    this.cloudSeaMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_SEA_VERT,
      fragmentShader: CLOUD_SEA_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uCloudA: { value: this.cloudACurrent.clone() },
        uCloudB: { value: this.cloudBCurrent.clone() },
      },
    })
    const cloudPlane = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), this.cloudSeaMat)
    cloudPlane.rotation.x = -Math.PI / 2
    cloudPlane.position.y = -4.6
    this.scene.add(cloudPlane)

    this.buildStarsAndDust()
    this.scene.add(this.edgesGroup)
    this.scene.add(this.sitesGroup)

    this.bindEvents()
    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(container)

    this.animate()
  }

  private buildStarsAndDust() {
    const rng = mulberry32(0x71c33)
    const starCount = 2600
    const starPos = new Float32Array(starCount * 3)
    const starCol = new Float32Array(starCount * 3)
    const palette = [new THREE.Color(0xffffff), new THREE.Color(0xbae6fd), new THREE.Color(0xfef3c7), new THREE.Color(0xe9d5ff)]
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * 2 * Math.PI
      const phi = Math.acos(2 * rng() - 1)
      const r = 68 + rng() * 78
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const c = palette[Math.floor(rng() * palette.length)]
      const b = 0.4 + rng() * 0.6
      starCol[i * 3] = c.r * b
      starCol[i * 3 + 1] = c.g * b
      starCol[i * 3 + 2] = c.b * b
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    this.deepStars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 0.55,
        map: this.glowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.scene.add(this.deepStars)

    // Drifting glowing foreground stardust
    const dustCount = 280
    const dustPos = new Float32Array(dustCount * 3)
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rng() - 0.5) * 52
      dustPos[i * 3 + 1] = -3.8 + rng() * 12
      dustPos[i * 3 + 2] = (rng() - 0.5) * 44
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
    this.stardustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        size: 0.26,
        map: this.glowTex,
        color: 0xd8f0ff,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.scene.add(this.stardustPoints)
  }

  public setWorld(
    biome: AtlasBiome,
    sites: Atlas3DSiteInput[],
    edges: Atlas3DEdgeInput[],
    transition: 'none' | 'dive' | 'ascend',
  ) {
    this.transitioning = false
    const pal = BIOME_PALETTES[biome]
    this.skyATarget.setHex(pal.skyA)
    this.skyBTarget.setHex(pal.skyB)
    this.accentTarget.setHex(pal.emissive)
    this.cloudATarget.setHex(pal.cloudA)
    this.cloudBTarget.setHex(pal.cloudB)
    this.centerLight.color.setHex(pal.emissive)

    this.clearGroup(this.sitesGroup)
    this.clearGroup(this.edgesGroup)
    this.siteRecords.clear()
    this.edgeRecords = []
    this.hitMeshes = []
    this.rayHoverId = null
    this.externalHoverId = null
    this.syncHoverState()

    sites.forEach((site, idx) => {
      const record = site.terrain ? this.createContinentRecord(site, idx) : this.createCrystalRecord(site, idx)
      this.siteRecords.set(site.id, record)
      this.sitesGroup.add(record.root)
      this.hitMeshes.push(record.hitMesh)
    })

    for (const edge of edges) {
      const src = this.siteRecords.get(edge.source)
      const dst = this.siteRecords.get(edge.target)
      if (!src || !dst) continue
      this.edgeRecords.push(this.createEdgeRecord(edge, src.input, dst.input))
    }

    if (sites.length > 0) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (const s of sites) {
        const pad = s.terrain ? 4.4 : 2.1
        minX = Math.min(minX, s.x - pad)
        maxX = Math.max(maxX, s.x + pad)
        minZ = Math.min(minZ, s.z - pad)
        maxZ = Math.max(maxZ, s.z + pad)
      }
      const cx = (minX + maxX) / 2
      const cz = (minZ + maxZ) / 2
      const spanX = Math.max(10, maxX - minX)
      const spanZ = Math.max(8, maxZ - minZ)
      const span = Math.max(spanX * 0.72, spanZ * 0.96)
      this.defaultPan.set(cx, 0, cz)
      this.defaultDistance = THREE.MathUtils.clamp(span * 1.24, 13.5, 32)

      if (transition !== 'none') {
        this.worldEnterTime = this.clock.elapsedTime
        this.panTarget.copy(this.defaultPan)
        this.panCurrent.copy(this.defaultPan)
        this.distanceTarget = this.defaultDistance
        this.azimuthTarget = 0
        this.polarTarget = 0.84
        // Cinematic arrival swoop
        this.distanceCurrent = transition === 'dive' ? this.defaultDistance * 1.38 : this.defaultDistance * 0.72
      }
    }
  }

  private createContinentRecord(site: Atlas3DSiteInput, index: number): SiteObjectRecord {
    const pal = BIOME_PALETTES[site.biome]
    const seed = hashSeed(site.id + ':' + site.biome)
    const root = new THREE.Group()
    root.position.set(site.x, 0, site.z)

    const visualGroup = new THREE.Group()
    root.add(visualGroup)

    const { topGeo, cliffGeo, rimPoints } = buildSculptedBiomeTerrain(site.biome, seed, pal, site.status)
    visualGroup.add(new THREE.Mesh(
      topGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.14, flatShading: true }),
    ))
    visualGroup.add(new THREE.Mesh(
      cliffGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.08, flatShading: true }),
    ))

    // Luminous shoreline rim
    const rimColor = site.weakCount > 0 ? 0xf59e0b : site.status === 'complete' ? 0x34d399 : pal.coast
    visualGroup.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(rimPoints),
      new THREE.LineBasicMaterial({ color: rimColor, transparent: true, opacity: site.status === 'unseen' ? 0.45 : 0.92 }),
    ))

    // Sculpted biome landmarks + satellite floating islets
    const { group: details, spinner, spinner2, orbiters } = buildBiomeDetailsAndLandmarks(site.biome, seed, pal, site.status)
    visualGroup.add(details)

    // Recommended quest beacon beam
    let beacon: THREE.Mesh | undefined
    if (site.next) {
      beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.72, 6.2, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: pal.emissive,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      beacon.position.y = 3.8
      visualGroup.add(beacon)
    }

    // 3D Fog of War billowing cloud veil for unseen continents
    let fogGroup: THREE.Group | undefined
    if (site.status === 'unseen') {
      fogGroup = new THREE.Group()
      const rng = mulberry32(seed ^ 0x9999)
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + rng() * 0.4
        const dist = 0.8 + rng() * 1.6
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.cloudTex,
          color: 0xa5c4e8,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        }))
        puff.position.set(Math.cos(angle) * dist, 1.65 + rng() * 0.6, Math.sin(angle) * dist)
        const sc = 3.2 + rng() * 1.5
        puff.scale.set(sc, sc * 0.62, 1)
        fogGroup.add(puff)
      }
      visualGroup.add(fogGroup)
    }

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.85, 3.2, 4.4, 16),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    hitMesh.position.y = 0.6
    hitMesh.userData.siteId = site.id
    root.add(hitMesh)

    return {
      input: site,
      root,
      visualGroup,
      hitMesh,
      spinner,
      spinner2,
      orbiters,
      fogGroup,
      beacon,
      phase: (seed % 1000) / 100,
      labelOffsetY: -1.45,
      currentLift: 0,
      riseDelay: index * 0.045,
    }
  }

  private createCrystalRecord(site: Atlas3DSiteInput, index: number): SiteObjectRecord {
    const pal = BIOME_PALETTES[site.biome]
    const seed = hashSeed(site.id)
    const root = new THREE.Group()
    root.position.set(site.x, 0, site.z)

    const visualGroup = new THREE.Group()
    root.add(visualGroup)

    const colorHex = site.status === 'complete' ? 0x34d399
      : site.status === 'explored' ? 0x67e8f9
      : site.status === 'active' ? 0x60a5fa
      : 0x94b2d6
    const emissiveHex = site.status === 'complete' ? 0x10b981
      : site.status === 'explored' ? 0x22d3ee
      : site.status === 'active' ? 0x38bdf8
      : pal.emissive

    // Translucent glass-like outer crystal + brilliant luminous inner core (pops with UnrealBloomPass!)
    const crystalGroup = new THREE.Group()
    crystalGroup.position.y = 1.45

    const outerCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.86, 0),
      new THREE.MeshPhysicalMaterial({
        color: colorHex,
        emissive: emissiveHex,
        emissiveIntensity: site.status === 'unseen' ? 0.45 : site.status === 'complete' ? 1.65 : 1.15,
        roughness: 0.08,
        metalness: 0.15,
        transmission: 0.45,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      }),
    )
    outerCrystal.scale.set(0.68, 1.5, 0.68)
    crystalGroup.add(outerCrystal)

    const innerCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: site.status === 'unseen' ? 0.45 : 0.9 }),
    )
    innerCore.scale.set(0.6, 1.4, 0.6)
    crystalGroup.add(innerCore)
    visualGroup.add(crystalGroup)

    // Floating runic sanctuary pedestal (not a harsh black lump)
    const baseStone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.55, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: pal.cliff, roughness: 0.55, metalness: 0.35, flatShading: true }),
    )
    baseStone.position.y = -0.05
    visualGroup.add(baseStone)

    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.045, 8, 40),
      new THREE.MeshBasicMaterial({
        color: site.weakCount > 0 ? 0xf59e0b : colorHex,
        transparent: true,
        opacity: site.status === 'unseen' ? 0.5 : 0.92,
      }),
    )
    baseRing.rotation.x = Math.PI / 2
    baseRing.position.y = 0.12
    visualGroup.add(baseRing)

    const outerRune = new THREE.Mesh(
      new THREE.TorusGeometry(1.52, 0.025, 6, 40),
      new THREE.MeshBasicMaterial({
        color: site.weakCount > 0 ? 0xf59e0b : emissiveHex,
        transparent: true,
        opacity: site.status === 'complete' || site.weakCount > 0 ? 0.85 : 0.38,
      }),
    )
    outerRune.rotation.x = Math.PI / 2
    outerRune.position.y = 0.22
    visualGroup.add(outerRune)

    // Recommended quest sky-beacon
    let beacon: THREE.Mesh | undefined
    if (site.next) {
      beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.55, 5.4, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      beacon.position.y = 3.1
      visualGroup.add(beacon)
    }

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.65, 3.2, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    hitMesh.position.y = 1.15
    hitMesh.userData.siteId = site.id
    root.add(hitMesh)

    return {
      input: site,
      root,
      visualGroup,
      hitMesh,
      spinner: crystalGroup,
      spinner2: outerRune,
      orbiters: [],
      beacon,
      phase: (seed % 1000) / 100,
      labelOffsetY: -0.7,
      currentLift: 0,
      riseDelay: index * 0.05,
    }
  }

  private createEdgeRecord(edge: Atlas3DEdgeInput, src: Atlas3DSiteInput, dst: Atlas3DSiteInput): EdgeObjectRecord {
    const start = new THREE.Vector3(src.x, src.terrain ? 0.55 : 0.55, src.z)
    const end = new THREE.Vector3(dst.x, dst.terrain ? 0.55 : 0.55, dst.z)
    const dist = start.distanceTo(end)
    const mid = start.clone().lerp(end, 0.5)
    mid.y += Math.min(4.2, Math.max(1.4, dist * 0.24))

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end)
    const tubeGeo = new THREE.TubeGeometry(curve, 36, edge.recommended ? 0.065 : 0.04, 6, false)
    const baseOpacity = edge.recommended ? 0.7 : 0.3
    const tubeMat = new THREE.MeshBasicMaterial({
      color: edge.recommended ? 0x93c5fd : 0x6488b8,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.edgesGroup.add(new THREE.Mesh(tubeGeo, tubeMat))

    const orbs: { mesh: THREE.Mesh; offset: number }[] = []
    const orbCount = edge.recommended ? 3 : 2
    for (let i = 0; i < orbCount; i++) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(edge.recommended ? 0.14 : 0.1, 8, 8),
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: edge.recommended ? 0.95 : 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      this.edgesGroup.add(orb)
      orbs.push({ mesh: orb, offset: i / orbCount })
    }

    return { input: edge, curve, tubeMat, orbs, baseOpacity, currentOpacity: baseOpacity }
  }

  public setExternalHover(id: string | null) {
    if (this.externalHoverId === id) return
    this.externalHoverId = id
    this.syncHoverState()
  }

  private syncHoverState() {
    const nextHover = this.externalHoverId ?? this.rayHoverId
    if (nextHover === this.activeHoverId) return
    this.activeHoverId = nextHover
    this.connectedIds.clear()
    this.connectedEdgeIds.clear()
    if (nextHover) {
      for (const edge of this.edgeRecords) {
        if (edge.input.source === nextHover || edge.input.target === nextHover) {
          this.connectedIds.add(edge.input.source)
          this.connectedIds.add(edge.input.target)
          this.connectedEdgeIds.add(edge.input.id)
        }
      }
    }
    this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab'
  }

  public zoomBy(delta: number) {
    this.distanceTarget = THREE.MathUtils.clamp(this.distanceTarget + delta, 8.5, 44)
  }

  public resetView() {
    this.panTarget.copy(this.defaultPan)
    this.distanceTarget = this.defaultDistance
    this.azimuthTarget = 0
    this.polarTarget = 0.84
  }

  public diveToSite(id: string, onDone: () => void) {
    const rec = this.siteRecords.get(id)
    if (!rec || this.reducedMotion) {
      onDone()
      return
    }
    this.transitioning = true
    this.panTarget.set(rec.input.x, 0, rec.input.z)
    this.distanceTarget = Math.max(7.5, this.distanceCurrent * 0.48)
    window.setTimeout(() => {
      if (!this.disposed) {
        this.transitioning = false
        onDone()
      }
    }, 300)
  }

  public ascendTransition(onDone: () => void) {
    if (this.reducedMotion) {
      onDone()
      return
    }
    this.transitioning = true
    this.distanceTarget = Math.min(42, this.distanceCurrent * 1.48)
    window.setTimeout(() => {
      if (!this.disposed) {
        this.transitioning = false
        onDone()
      }
    }, 240)
  }

  public focusSite(id: string, onDone: () => void) {
    const rec = this.siteRecords.get(id)
    if (!rec || this.reducedMotion) {
      onDone()
      return
    }
    this.panTarget.set(rec.input.x, 0, rec.input.z)
    this.distanceTarget = Math.min(this.distanceTarget, 12.5)
    window.setTimeout(() => {
      if (!this.disposed) onDone()
    }, 160)
  }

  private updateRayHover(clientX: number, clientY: number) {
    if (this.dragging || this.transitioning) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false)
    this.rayHoverId = hits.length > 0 ? (hits[0].object.userData.siteId as string) : null
    this.syncHoverState()
  }

  private bindEvents() {
    const el = this.renderer.domElement

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
        this.dragging = 'orbit'
      } else if (e.button === 0) {
        this.dragging = 'pan'
      } else {
        return
      }
      el.setPointerCapture(e.pointerId)
      this.dragStartX = e.clientX
      this.dragStartY = e.clientY
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.movedDistance = 0
      el.style.cursor = 'grabbing'
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!this.dragging) {
        this.updateRayHover(e.clientX, e.clientY)
        return
      }
      const dx = e.clientX - this.lastX
      const dy = e.clientY - this.lastY
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.movedDistance += Math.hypot(dx, dy)

      if (this.dragging === 'pan') {
        const panScale = this.distanceCurrent * 0.00145
        const cos = Math.cos(this.azimuthCurrent)
        const sin = Math.sin(this.azimuthCurrent)
        this.panTarget.x = THREE.MathUtils.clamp(this.panTarget.x + (-dx * cos - dy * sin) * panScale, -32, 32)
        this.panTarget.z = THREE.MathUtils.clamp(this.panTarget.z + (dx * sin - dy * cos) * panScale, -28, 28)
      } else if (this.dragging === 'orbit') {
        this.azimuthTarget -= dx * 0.0065
        this.polarTarget = THREE.MathUtils.clamp(this.polarTarget - dy * 0.0055, 0.44, 1.2)
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      const wasClick = this.dragging === 'pan' && this.movedDistance < 6 && Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) < 6
      this.dragging = null
      el.style.cursor = this.activeHoverId ? 'pointer' : 'grab'
      if (wasClick) {
        this.updateRayHover(e.clientX, e.clientY)
        if (this.activeHoverId) this.onSelectSite(this.activeHoverId)
      }
    }

    const onPointerLeave = () => {
      if (!this.dragging) {
        this.rayHoverId = null
        this.syncHoverState()
      }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = Math.sign(e.deltaY) * Math.min(2.8, Math.abs(e.deltaY) * 0.012)
      this.zoomBy(factor)
    }

    const onContextMenu = (e: MouseEvent) => e.preventDefault()

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerUp)
    el.addEventListener('pointerleave', onPointerLeave)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('contextmenu', onContextMenu)

    this.unbindEvents = () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerUp)
      el.removeEventListener('pointerleave', onPointerLeave)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('contextmenu', onContextMenu)
    }
  }

  private unbindEvents: () => void = () => {}

  private handleResize() {
    if (this.disposed) return
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
    this.bloomPass.setSize(w, h)
  }

  private animate = () => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.animate)

    const dt = Math.min(0.05, this.clock.getDelta())
    const t = this.clock.elapsedTime
    const damp = 1 - Math.exp(-8.5 * dt)

    // Smooth camera damping
    this.panCurrent.lerp(this.panTarget, damp)
    this.distanceCurrent = THREE.MathUtils.lerp(this.distanceCurrent, this.distanceTarget, damp)
    this.azimuthCurrent = THREE.MathUtils.lerp(this.azimuthCurrent, this.azimuthTarget, damp)
    this.polarCurrent = THREE.MathUtils.lerp(this.polarCurrent, this.polarTarget, damp)

    const sinP = Math.sin(this.polarCurrent)
    const cosP = Math.cos(this.polarCurrent)
    this.camera.position.set(
      this.panCurrent.x + this.distanceCurrent * sinP * Math.sin(this.azimuthCurrent),
      this.panCurrent.y + this.distanceCurrent * cosP,
      this.panCurrent.z + this.distanceCurrent * sinP * Math.cos(this.azimuthCurrent),
    )
    this.camera.lookAt(this.panCurrent)

    // Smooth shader biome color transitions
    const colorDamp = 1 - Math.exp(-3.2 * dt)
    this.skyACurrent.lerp(this.skyATarget, colorDamp)
    this.skyBCurrent.lerp(this.skyBTarget, colorDamp)
    this.accentCurrent.lerp(this.accentTarget, colorDamp)
    this.cloudACurrent.lerp(this.cloudATarget, colorDamp)
    this.cloudBCurrent.lerp(this.cloudBTarget, colorDamp)

    this.nebulaMat.uniforms.uTime.value = this.reducedMotion ? 0 : t
    this.nebulaMat.uniforms.uColorA.value.copy(this.skyACurrent)
    this.nebulaMat.uniforms.uColorB.value.copy(this.skyBCurrent)
    this.nebulaMat.uniforms.uAccent.value.copy(this.accentCurrent)

    this.cloudSeaMat.uniforms.uTime.value = this.reducedMotion ? 0 : t
    this.cloudSeaMat.uniforms.uCloudA.value.copy(this.cloudACurrent)
    this.cloudSeaMat.uniforms.uCloudB.value.copy(this.cloudBCurrent)
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.color.copy(this.skyACurrent)

    if (!this.reducedMotion) {
      if (this.deepStars) this.deepStars.rotation.y = t * 0.004
      if (this.stardustPoints) this.stardustPoints.rotation.y = -t * 0.012
    }

    // Animate continents, crystals, satellite islets, rise-in arrival & project labels
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    const proj = new THREE.Vector3()
    const worldAnchor = new THREE.Vector3()
    const labels: ProjectedLabel[] = []
    const sinceEnter = t - this.worldEnterTime

    for (const rec of this.siteRecords.values()) {
      const isFocus = this.activeHoverId === rec.input.id
      const isNeighbor = this.activeHoverId !== null && this.connectedIds.has(rec.input.id)

      // Smooth rise-in animation when entering a new layer
      const rawRise = this.reducedMotion ? 1 : THREE.MathUtils.clamp((sinceEnter - rec.riseDelay) / 0.48, 0, 1)
      const riseEase = 1 - Math.pow(1 - rawRise, 3)
      const riseOffsetY = (1 - riseEase) * -2.8
      const riseScale = 0.72 + 0.28 * riseEase
      rec.visualGroup.scale.setScalar(riseScale)

      const targetLift = isFocus ? 0.62 : isNeighbor ? 0.2 : 0
      rec.currentLift = THREE.MathUtils.lerp(rec.currentLift, targetLift, damp)
      const bob = this.reducedMotion ? 0 : Math.sin(t * 0.92 + rec.phase) * (rec.input.terrain ? 0.14 : 0.17)
      rec.visualGroup.position.y = riseOffsetY + rec.currentLift + bob

      if (!this.reducedMotion) {
        if (rec.spinner) {
          rec.spinner.rotation.y += dt * (rec.input.terrain ? 0.55 : 0.95)
          if (rec.input.biome === 'astral' && rec.input.terrain) rec.spinner.rotation.x += dt * 0.28
        }
        if (rec.spinner2) {
          rec.spinner2.rotation.z -= dt * 0.42
          rec.spinner2.rotation.y -= dt * 0.35
        }
        if (rec.fogGroup) rec.fogGroup.rotation.y = t * 0.07 + rec.phase
        for (const orb of rec.orbiters) {
          const a = orb.angle + t * orb.speed
          orb.mesh.position.set(
            Math.cos(a) * orb.radius,
            orb.y + Math.sin(t * 1.1 + a) * 0.14,
            Math.sin(a) * orb.radius,
          )
          orb.mesh.rotation.y += dt * 0.25
        }
      }
      if (rec.beacon) {
        ;(rec.beacon.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(t * 2.2 + rec.phase) * 0.07
      }

      worldAnchor.set(rec.input.x, rec.labelOffsetY + rec.currentLift * 0.5 + riseOffsetY, rec.input.z + (rec.input.terrain ? 2.45 : 1.15))
      const camDist = this.camera.position.distanceTo(worldAnchor)
      const distScale = THREE.MathUtils.clamp(21 / Math.max(10, camDist), 0.78, 1.08)

      proj.copy(worldAnchor).project(this.camera)
      const visible = proj.z < 1 && proj.x > -1.2 && proj.x < 1.2 && proj.y > -1.2 && proj.y < 1.2
      labels.push({
        id: rec.input.id,
        x: (proj.x * 0.5 + 0.5) * width,
        y: (-proj.y * 0.5 + 0.5) * height,
        scale: distScale,
        visible: visible && riseEase > 0.2,
        spotlight: !this.activeHoverId ? null : isFocus ? 'focus' : isNeighbor ? 'neighbor' : 'dimmed',
      })
    }

    for (const edge of this.edgeRecords) {
      const isHot = this.activeHoverId !== null && this.connectedEdgeIds.has(edge.input.id)
      const isDim = this.activeHoverId !== null && !isHot
      const targetOp = isHot ? 0.95 : isDim ? 0.08 : edge.baseOpacity
      edge.currentOpacity = THREE.MathUtils.lerp(edge.currentOpacity, targetOp, damp)
      edge.tubeMat.opacity = edge.currentOpacity
      edge.tubeMat.color.setHex(isHot ? 0xe0f2fe : edge.input.recommended ? 0x93c5fd : 0x6488b8)

      const speed = isHot ? 0.44 : edge.input.recommended ? 0.28 : 0.16
      for (const orb of edge.orbs) {
        const u = (t * speed + orb.offset) % 1
        edge.curve.getPoint(u, orb.mesh.position)
        orb.mesh.visible = !isDim
      }
    }

    this.composer.render()
    this.onProjectLabels(labels)
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const obj = group.children[0]
      group.remove(obj)
      obj.traverse(child => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
          child.geometry?.dispose()
          const mats = Array.isArray(child.material) ? child.material : [child.material]
          for (const m of mats) m?.dispose()
        } else if (child instanceof THREE.Sprite) {
          child.material?.dispose()
        }
      })
    }
  }

  public dispose() {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.unbindEvents()
    this.resizeObserver.disconnect()
    this.clearGroup(this.sitesGroup)
    this.clearGroup(this.edgesGroup)
    this.nebulaMat.dispose()
    this.cloudSeaMat.dispose()
    this.deepStars?.geometry.dispose()
    ;(this.deepStars?.material as THREE.Material | undefined)?.dispose()
    this.stardustPoints?.geometry.dispose()
    ;(this.stardustPoints?.material as THREE.Material | undefined)?.dispose()
    this.glowTex.dispose()
    this.cloudTex.dispose()
    this.composer.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement)
    }
  }
}
