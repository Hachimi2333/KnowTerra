import * as THREE from 'three'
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
  visible: boolean
  spotlight: 'focus' | 'neighbor' | 'dimmed' | null
}

interface Biome3DPalette {
  coast: number
  mid: number
  peak: number
  cliff: number
  emissive: number
  skyBg: number
  nebula: number
  ring: number
}

const BIOME_PALETTES: Record<AtlasBiome, Biome3DPalette> = {
  anemo: {
    coast: 0x2dd4bf, mid: 0x165b5c, peak: 0x99f6e4, cliff: 0x0d2830,
    emissive: 0x5eead4, skyBg: 0x061018, nebula: 0x134e4a, ring: 0x5eead4,
  },
  geo: {
    coast: 0xf59e0b, mid: 0x784418, peak: 0xfde68a, cliff: 0x2a1a0e,
    emissive: 0xfbbf24, skyBg: 0x0e0a06, nebula: 0x451a03, ring: 0xfcd34d,
  },
  electro: {
    coast: 0xa78bfa, mid: 0x3b1f6e, peak: 0xe9d5ff, cliff: 0x1b1033,
    emissive: 0xc084fc, skyBg: 0x090714, nebula: 0x2e1065, ring: 0xc4b5fd,
  },
  hydro: {
    coast: 0x38bdf8, mid: 0x124472, peak: 0xbae6fd, cliff: 0x0b1f38,
    emissive: 0x7dd3fc, skyBg: 0x050c17, nebula: 0x0c4a6e, ring: 0x7dd3fc,
  },
  pyro: {
    coast: 0xfb7185, mid: 0x6b2032, peak: 0xfecdd3, cliff: 0x290e17,
    emissive: 0xfda4af, skyBg: 0x10070b, nebula: 0x4c0519, ring: 0xfda4af,
  },
  astral: {
    coast: 0x94a3b8, mid: 0x2b3c58, peak: 0xe2e8f0, cliff: 0x111a2c,
    emissive: 0xcbd5e1, skyBg: 0x060b14, nebula: 0x1e293b, ring: 0x94a3b8,
  },
}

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
  grad.addColorStop(0.35, mid)
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function buildIslandTopGeometry(seed: number, palette: Biome3DPalette, status: Atlas3DStatus): {
  topGeo: THREE.BufferGeometry
  cliffGeo: THREE.BufferGeometry
  rimPoints: THREE.Vector3[]
} {
  const rng = mulberry32(seed)
  const radialSegs = 32
  const rings = 5
  const baseRadius = 2.65
  const harmonic1 = rng() * Math.PI * 2
  const harmonic2 = rng() * Math.PI * 2
  const harmonic3 = rng() * Math.PI * 2
  const amp1 = 0.14 + rng() * 0.1
  const amp2 = 0.08 + rng() * 0.08
  const amp3 = 0.04 + rng() * 0.05

  const radiusAt = (angle: number) =>
    baseRadius * (1 + amp1 * Math.sin(angle * 2 + harmonic1) + amp2 * Math.cos(angle * 3 + harmonic2) + amp3 * Math.sin(angle * 5 + harmonic3))

  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []

  const cCoast = new THREE.Color(palette.coast)
  const cMid = new THREE.Color(palette.mid)
  const cPeak = new THREE.Color(palette.peak)
  const cFogged = new THREE.Color(0x28364d)
  const isUnseen = status === 'unseen'
  const isComplete = status === 'complete'

  if (isUnseen) {
    cCoast.lerp(cFogged, 0.58)
    cMid.lerp(cFogged, 0.65)
    cPeak.lerp(cFogged, 0.55)
  } else if (isComplete) {
    cCoast.lerp(new THREE.Color(0x34d399), 0.25)
    cPeak.lerp(new THREE.Color(0xffffff), 0.2)
  }

  // Center vertex (summit)
  const centerHeight = 1.05 + rng() * 0.45
  positions.push(0, centerHeight, 0)
  colors.push(cPeak.r, cPeak.g, cPeak.b)

  const rimPoints: THREE.Vector3[] = []
  const tmpColor = new THREE.Color()

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings
    for (let s = 0; s < radialSegs; s++) {
      const angle = (s / radialSegs) * Math.PI * 2
      const maxR = radiusAt(angle)
      const rad = maxR * frac
      const x = Math.cos(angle) * rad
      const z = Math.sin(angle) * rad

      let y = 0
      if (r < rings) {
        const ridge = Math.sin(angle * 3 + harmonic2) * 0.18 + Math.cos(angle * 4 - harmonic1) * 0.12
        const dome = Math.pow(1 - frac, 1.35) * centerHeight
        y = Math.max(0.08, dome + ridge * (1 - frac * 0.65) + (rng() - 0.5) * 0.14)
      } else {
        y = 0.02
        rimPoints.push(new THREE.Vector3(x, 0.08, z))
      }

      positions.push(x, y, z)
      if (frac > 0.78) {
        tmpColor.copy(cMid).lerp(cCoast, (frac - 0.78) / 0.22)
      } else if (y > centerHeight * 0.55) {
        tmpColor.copy(cMid).lerp(cPeak, Math.min(1, (y - centerHeight * 0.55) / (centerHeight * 0.45)))
      } else {
        tmpColor.copy(cMid)
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b)
    }
  }

  // Center fan
  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    indices.push(0, 1 + next, 1 + s)
  }
  // Ring quads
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

  // Inverted jagged floating rock underside (cliff)
  const cliffPos: number[] = []
  const cliffColors: number[] = []
  const cliffIndices: number[] = []
  const cCliffTop = new THREE.Color(palette.cliff).lerp(cMid, 0.28)
  const cCliffBot = new THREE.Color(palette.cliff).multiplyScalar(0.55)
  const cliffRings = 3
  const tipDepth = -2.35 - rng() * 0.6

  for (let r = 0; r < cliffRings; r++) {
    const frac = r / cliffRings // 0 = rim, 1 -> toward tip
    const scale = r === 0 ? 1 : r === 1 ? 0.72 : 0.36
    const depth = r === 0 ? 0.02 : r === 1 ? tipDepth * 0.42 : tipDepth * 0.78
    for (let s = 0; s < radialSegs; s++) {
      const angle = (s / radialSegs) * Math.PI * 2
      const jitter = r === 0 ? 1 : 0.88 + rng() * 0.24
      const rad = radiusAt(angle) * scale * jitter
      const yJitter = r === 0 ? 0 : (rng() - 0.5) * 0.28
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

  return { topGeo, cliffGeo, rimPoints }
}

function buildBiomeLandmark(biome: AtlasBiome, palette: Biome3DPalette, status: Atlas3DStatus): {
  group: THREE.Group
  spinner?: THREE.Object3D
  spinner2?: THREE.Object3D
} {
  const group = new THREE.Group()
  const emissiveIntensity = status === 'unseen' ? 0.22 : status === 'complete' ? 1.15 : 0.72
  const glowMat = new THREE.MeshStandardMaterial({
    color: palette.peak,
    emissive: palette.emissive,
    emissiveIntensity,
    roughness: 0.25,
    metalness: 0.3,
    flatShading: true,
  })
  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.coast,
    emissive: palette.emissive,
    emissiveIntensity: emissiveIntensity * 0.7,
    roughness: 0.35,
    metalness: 0.55,
    flatShading: true,
  })

  if (biome === 'anemo') {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.35, 6), accentMat)
    spire.position.y = 0.68
    group.add(spire)
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.035, 8, 32), glowMat)
    ring1.position.y = 0.85
    ring1.rotation.x = Math.PI * 0.42
    group.add(ring1)
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 8, 24), glowMat)
    ring2.position.y = 1.05
    ring2.rotation.x = Math.PI * 0.32
    group.add(ring2)
    return { group, spinner: ring1, spinner2: ring2 }
  }

  if (biome === 'geo') {
    const offsets = [
      [-0.45, 0.45, 0.32, 0.9],
      [0.48, 0.32, -0.35, 0.65],
      [-0.18, 0.55, -0.48, 1.1],
      [0.32, 0.28, 0.46, 0.55],
    ]
    for (const [x, y, z, h] of offsets) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 6), accentMat)
      pillar.position.set(x, y, z)
      group.add(pillar)
    }
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat)
    crystal.position.y = 1.35
    group.add(crystal)
    return { group, spinner: crystal }
  }

  if (biome === 'electro') {
    const shards = [
      [0, 0.8, 0, 0.22, 1.5, 0.06],
      [-0.42, 0.52, 0.22, 0.16, 1.0, -0.25],
      [0.4, 0.58, -0.24, 0.17, 1.12, 0.28],
    ]
    for (const [x, y, z, r, h, tilt] of shards) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), glowMat)
      shard.position.set(x, y, z)
      shard.rotation.z = tilt
      group.add(shard)
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.03, 6, 28), accentMat)
    ring.position.y = 0.92
    ring.rotation.set(0.55, 0.2, 0.35)
    group.add(ring)
    return { group, spinner: ring }
  }

  if (biome === 'hydro') {
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glowMat)
    prism.scale.set(0.75, 1.5, 0.75)
    prism.position.y = 0.92
    group.add(prism)
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.03, 8, 36), accentMat)
    r1.rotation.x = Math.PI / 2
    r1.position.y = 0.42
    group.add(r1)
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.025, 8, 32), glowMat)
    r2.rotation.x = Math.PI / 2
    r2.position.y = 0.72
    group.add(r2)
    return { group, spinner: prism, spinner2: r2 }
  }

  if (biome === 'pyro') {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.72, 0.85, 7), accentMat)
    cone.position.y = 0.42
    group.add(cone)
    const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), glowMat)
    ember.position.y = 1.2
    group.add(ember)
    return { group, spinner: ember }
  }

  // astral: armillary astrolabe
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), glowMat)
  core.position.y = 0.95
  group.add(core)
  const outer = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 8, 36), accentMat)
  outer.position.y = 0.95
  outer.rotation.x = 0.55
  group.add(outer)
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.025, 8, 32), glowMat)
  inner.position.y = 0.95
  inner.rotation.y = 0.8
  group.add(inner)
  return { group, spinner: outer, spinner2: inner }
}

interface SiteObjectRecord {
  input: Atlas3DSiteInput
  root: THREE.Group
  visualGroup: THREE.Group
  hitMesh: THREE.Mesh
  spinner?: THREE.Object3D
  spinner2?: THREE.Object3D
  fogGroup?: THREE.Group
  rimLine?: THREE.LineLoop | THREE.Mesh
  beacon?: THREE.Mesh
  phase: number
  baseY: number
  labelOffsetY: number
  currentLift: number
  currentDim: number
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
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private glowTex: THREE.CanvasTexture
  private cloudTex: THREE.CanvasTexture

  private worldGroup = new THREE.Group()
  private sitesGroup = new THREE.Group()
  private edgesGroup = new THREE.Group()
  private astrolabeGroup = new THREE.Group()
  private nebulaSprites: THREE.Sprite[] = []
  private stardustPoints: THREE.Points | null = null
  private deepStars: THREE.Points | null = null
  private hemiLight: THREE.HemisphereLight
  private centerLight: THREE.PointLight

  private siteRecords = new Map<string, SiteObjectRecord>()
  private edgeRecords: EdgeObjectRecord[] = []
  private hitMeshes: THREE.Mesh[] = []

  // Camera spherical-orbit + pan state with damping
  private panTarget = new THREE.Vector3(0, 0, 0)
  private panCurrent = new THREE.Vector3(0, 0, 0)
  private distanceTarget = 22
  private distanceCurrent = 22
  private azimuthTarget = 0
  private azimuthCurrent = 0
  private polarTarget = 0.86 // ~49 degrees
  private polarCurrent = 0.86

  private defaultPan = new THREE.Vector3(0, 0, 0)
  private defaultDistance = 22

  // Sky / biome smooth lerp
  private bgCurrent = new THREE.Color(0x060b14)
  private bgTarget = new THREE.Color(0x060b14)
  private nebulaCurrent = new THREE.Color(0x1e293b)
  private nebulaTarget = new THREE.Color(0x1e293b)

  // Interaction
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2(-99, -99)
  private hoveredId: string | null = null
  private connectedIds = new Set<string>()
  private connectedEdgeIds = new Set<string>()

  private dragging: 'pan' | 'orbit' | null = null
  private dragStartX = 0
  private dragStartY = 0
  private lastX = 0
  private lastY = 0
  private movedDistance = 0
  private diving = false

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
    this.scene.background = this.bgCurrent.clone()
    this.scene.fog = new THREE.FogExp2(0x060b14, 0.0115)

    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 240)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.18
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    container.appendChild(this.renderer.domElement)

    this.glowTex = createSoftGlowTexture(128, 'rgba(255,255,255,1)', 'rgba(200,230,255,0.35)')
    this.cloudTex = createSoftGlowTexture(128, 'rgba(215,232,255,0.65)', 'rgba(148,184,228,0.22)')

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xa5c8ff, 0x0c1526, 0.95)
    this.scene.add(this.hemiLight)

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.55)
    keyLight.position.set(14, 24, 14)
    this.scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85)
    rimLight.position.set(-18, 10, -16)
    this.scene.add(rimLight)

    this.centerLight = new THREE.PointLight(0x7dd3fc, 1.4, 48, 1.4)
    this.centerLight.position.set(0, 5, 0)
    this.scene.add(this.centerLight)

    this.buildSkyEnvironment()
    this.worldGroup.add(this.edgesGroup)
    this.worldGroup.add(this.sitesGroup)
    this.scene.add(this.worldGroup)

    this.bindEvents()
    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(container)

    this.animate()
  }

  private buildSkyEnvironment() {
    // 1. Deep 3D starfield dome (moves with real 3D camera parallax)
    const starCount = 2200
    const starPos = new Float32Array(starCount * 3)
    const starCol = new Float32Array(starCount * 3)
    const rng = mulberry32(0x57a29)
    const palette = [new THREE.Color(0xffffff), new THREE.Color(0xbae6fd), new THREE.Color(0xfef3c7), new THREE.Color(0xc7d2fe)]
    for (let i = 0; i < starCount; i++) {
      const u = rng()
      const v = rng()
      const theta = u * 2 * Math.PI
      const phi = Math.acos(2 * v - 1)
      const r = 58 + rng() * 62
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const c = palette[Math.floor(rng() * palette.length)]
      const b = 0.45 + rng() * 0.55
      starCol[i * 3] = c.r * b
      starCol[i * 3 + 1] = c.g * b
      starCol[i * 3 + 2] = c.b * b
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 0.45,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.deepStars = new THREE.Points(starGeo, starMat)
    this.scene.add(this.deepStars)

    // 2. Volumetric mid-depth nebula sprites
    const nebulaCoords = [
      [-18, -11, -14, 34],
      [16, -13, -10, 38],
      [0, -15, 12, 32],
      [-12, -10, 14, 28],
      [20, -12, 10, 30],
    ]
    for (const [x, y, z, scale] of nebulaCoords) {
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTex,
        color: this.nebulaCurrent.clone(),
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.set(x, y, z)
      sprite.scale.set(scale, scale * 0.72, 1)
      this.scene.add(sprite)
      this.nebulaSprites.push(sprite)
    }

    // 3. Giant 3D Observatory Astrolabe Rings far below islands
    this.astrolabeGroup.position.y = -6.8
    const ringRadii = [11.5, 17.5, 24.0]
    ringRadii.forEach((radius, idx) => {
      const geo = new THREE.RingGeometry(radius - 0.04, radius + 0.04, 96)
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: idx === 1 ? 0.14 : 0.08,
        depthWrite: false,
      })
      const ring = new THREE.Mesh(geo, mat)
      ring.rotation.x = -Math.PI / 2
      this.astrolabeGroup.add(ring)
    })
    // Subtle cross-axis lines
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-26, 0, 0), new THREE.Vector3(26, 0, 0),
      new THREE.Vector3(0, 0, -26), new THREE.Vector3(0, 0, 26),
    ])
    const axisMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.07 })
    this.astrolabeGroup.add(new THREE.LineSegments(axisGeo, axisMat))
    this.scene.add(this.astrolabeGroup)

    // 4. Foreground drifting stardust motes
    const dustCount = 240
    const dustPos = new Float32Array(dustCount * 3)
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rng() - 0.5) * 44
      dustPos[i * 3 + 1] = -4 + rng() * 11
      dustPos[i * 3 + 2] = (rng() - 0.5) * 38
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
    const dustMat = new THREE.PointsMaterial({
      size: 0.24,
      map: this.glowTex,
      color: 0xcbe8ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.stardustPoints = new THREE.Points(dustGeo, dustMat)
    this.scene.add(this.stardustPoints)
  }

  public setWorld(biome: AtlasBiome, sites: Atlas3DSiteInput[], edges: Atlas3DEdgeInput[], resetCamera: boolean) {
    this.diving = false
    const pal = BIOME_PALETTES[biome]
    this.bgTarget.setHex(pal.skyBg)
    this.nebulaTarget.setHex(pal.nebula)
    this.centerLight.color.setHex(pal.emissive)

    // Clear old sites & edges
    this.clearGroup(this.sitesGroup)
    this.clearGroup(this.edgesGroup)
    this.siteRecords.clear()
    this.edgeRecords = []
    this.hitMeshes = []
    this.hoveredId = null
    this.connectedIds.clear()
    this.connectedEdgeIds.clear()

    // Build new 3D sites
    for (const site of sites) {
      const record = site.terrain ? this.createContinentRecord(site) : this.createCrystalRecord(site)
      this.siteRecords.set(site.id, record)
      this.sitesGroup.add(record.root)
      this.hitMeshes.push(record.hitMesh)
    }

    // Build 3D arched leyline bridges
    for (const edge of edges) {
      const src = this.siteRecords.get(edge.source)
      const dst = this.siteRecords.get(edge.target)
      if (!src || !dst) continue
      const rec = this.createEdgeRecord(edge, src.input, dst.input)
      this.edgeRecords.push(rec)
    }

    // Compute auto-fit camera framing
    if (sites.length > 0) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (const s of sites) {
        const pad = s.terrain ? 3.2 : 1.6
        minX = Math.min(minX, s.x - pad)
        maxX = Math.max(maxX, s.x + pad)
        minZ = Math.min(minZ, s.z - pad)
        maxZ = Math.max(maxZ, s.z + pad)
      }
      const cx = (minX + maxX) / 2
      const cz = (minZ + maxZ) / 2
      const spanX = Math.max(9, maxX - minX)
      const spanZ = Math.max(8, maxZ - minZ)
      const span = Math.max(spanX * 0.78, spanZ * 1.05)
      const isDesktop = this.container.clientWidth >= 768
      this.defaultPan.set(cx - (isDesktop ? 1.5 : 0), 0, cz - (isDesktop ? 0.6 : 0))
      this.defaultDistance = THREE.MathUtils.clamp(span * 1.55, 14.5, 36)

      if (resetCamera) {
        this.panTarget.copy(this.defaultPan)
        this.distanceTarget = this.defaultDistance
        this.azimuthTarget = 0
        this.polarTarget = 0.86
        // Slight dramatic zoom-in settle when switching layers
        this.distanceCurrent = this.defaultDistance * 1.18
        this.panCurrent.copy(this.defaultPan)
      }
    }
  }

  private createContinentRecord(site: Atlas3DSiteInput): SiteObjectRecord {
    const pal = BIOME_PALETTES[site.biome]
    const seed = hashSeed(site.id + ':' + site.biome)
    const root = new THREE.Group()
    root.position.set(site.x, 0, site.z)

    const visualGroup = new THREE.Group()
    root.add(visualGroup)

    const { topGeo, cliffGeo, rimPoints } = buildIslandTopGeometry(seed, pal, site.status)
    const topMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.12,
      flatShading: true,
    })
    const topMesh = new THREE.Mesh(topGeo, topMat)
    visualGroup.add(topMesh)

    const cliffMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.08,
      flatShading: true,
    })
    const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat)
    visualGroup.add(cliffMesh)

    // Coastal luminous rim loop
    const rimGeo = new THREE.BufferGeometry().setFromPoints(rimPoints)
    const rimColor = site.weakCount > 0 ? 0xf59e0b : site.status === 'complete' ? 0x34d399 : pal.coast
    const rimMat = new THREE.LineBasicMaterial({
      color: rimColor,
      transparent: true,
      opacity: site.status === 'unseen' ? 0.42 : 0.88,
    })
    const rimLine = new THREE.LineLoop(rimGeo, rimMat)
    visualGroup.add(rimLine)

    // Biome 3D animated landmark on summit
    const { group: landmark, spinner, spinner2 } = buildBiomeLandmark(site.biome, pal, site.status)
    landmark.position.y = 0.95
    visualGroup.add(landmark)

    // Recommended quest beacon
    let beacon: THREE.Mesh | undefined
    if (site.next) {
      const beaconGeo = new THREE.CylinderGeometry(0.18, 0.55, 5.2, 16, 1, true)
      const beaconMat = new THREE.MeshBasicMaterial({
        color: pal.emissive,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      beacon = new THREE.Mesh(beaconGeo, beaconMat)
      beacon.position.y = 3.2
      visualGroup.add(beacon)
    }

    // 3D Fog of War clouds over unseen continents
    let fogGroup: THREE.Group | undefined
    if (site.status === 'unseen') {
      fogGroup = new THREE.Group()
      const rng = mulberry32(seed ^ 0x9999)
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2 + rng() * 0.5
        const dist = 0.65 + rng() * 1.1
        const mat = new THREE.SpriteMaterial({
          map: this.cloudTex,
          color: 0x94b4d8,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        })
        const puff = new THREE.Sprite(mat)
        puff.position.set(Math.cos(angle) * dist, 1.35 + rng() * 0.5, Math.sin(angle) * dist)
        const sc = 2.6 + rng() * 1.2
        puff.scale.set(sc, sc * 0.65, 1)
        fogGroup.add(puff)
      }
      visualGroup.add(fogGroup)
    }

    // Generous invisible hit cylinder for rock-solid Raycasting
    const hitGeo = new THREE.CylinderGeometry(2.9, 2.4, 3.6, 16)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    const hitMesh = new THREE.Mesh(hitGeo, hitMat)
    hitMesh.position.y = 0.4
    hitMesh.userData.siteId = site.id
    root.add(hitMesh)

    return {
      input: site,
      root,
      visualGroup,
      hitMesh,
      spinner,
      spinner2,
      fogGroup,
      rimLine,
      beacon,
      phase: (seed % 1000) / 100,
      baseY: 0,
      labelOffsetY: -1.15,
      currentLift: 0,
      currentDim: 1,
    }
  }

  private createCrystalRecord(site: Atlas3DSiteInput): SiteObjectRecord {
    const pal = BIOME_PALETTES[site.biome]
    const seed = hashSeed(site.id)
    const root = new THREE.Group()
    root.position.set(site.x, 0, site.z)

    const visualGroup = new THREE.Group()
    root.add(visualGroup)

    const colorHex = site.status === 'complete' ? 0x34d399
      : site.status === 'explored' ? 0x67e8f9
      : site.status === 'active' ? 0x60a5fa
      : 0x8da4c4
    const emissiveHex = site.status === 'complete' ? 0x10b981
      : site.status === 'explored' ? 0x22d3ee
      : site.status === 'active' ? 0x3b82f6
      : pal.emissive

    // Floating faceted waypoint crystal
    const crystalGeo = new THREE.OctahedronGeometry(0.68, 0)
    const crystalMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: emissiveHex,
      emissiveIntensity: site.status === 'unseen' ? 0.28 : site.status === 'complete' ? 1.15 : 0.78,
      roughness: 0.2,
      metalness: 0.4,
      flatShading: true,
    })
    const crystal = new THREE.Mesh(crystalGeo, crystalMat)
    crystal.scale.set(0.72, 1.42, 0.72)
    crystal.position.y = 1.15
    visualGroup.add(crystal)

    // Pedestal runic ring
    const baseRingGeo = new THREE.TorusGeometry(0.95, 0.045, 8, 36)
    const baseRingMat = new THREE.MeshBasicMaterial({
      color: site.weakCount > 0 ? 0xf59e0b : colorHex,
      transparent: true,
      opacity: site.status === 'unseen' ? 0.45 : 0.85,
    })
    const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat)
    baseRing.rotation.x = Math.PI / 2
    baseRing.position.y = 0.08
    visualGroup.add(baseRing)

    // Inner stone base
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.85, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0x132036, roughness: 0.7, metalness: 0.3, flatShading: true }),
    )
    baseDisc.position.y = 0.02
    visualGroup.add(baseDisc)

    // Outer mastery or weak halo
    let spinner2: THREE.Object3D | undefined
    if (site.status === 'complete' || site.weakCount > 0) {
      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.28, 0.03, 6, 36),
        new THREE.MeshBasicMaterial({
          color: site.weakCount > 0 ? 0xf59e0b : 0x34d399,
          transparent: true,
          opacity: 0.75,
        }),
      )
      outerRing.rotation.x = Math.PI / 2
      outerRing.position.y = 0.14
      visualGroup.add(outerRing)
      spinner2 = outerRing
    }

    // Soft vertical quest beacon for recommended next node
    let beacon: THREE.Mesh | undefined
    if (site.next) {
      const beaconGeo = new THREE.CylinderGeometry(0.12, 0.42, 4.4, 16, 1, true)
      const beaconMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      beacon = new THREE.Mesh(beaconGeo, beaconMat)
      beacon.position.y = 2.6
      visualGroup.add(beacon)
    }

    const hitGeo = new THREE.CylinderGeometry(1.45, 1.45, 2.8, 12)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    const hitMesh = new THREE.Mesh(hitGeo, hitMat)
    hitMesh.position.y = 1.0
    hitMesh.userData.siteId = site.id
    root.add(hitMesh)

    return {
      input: site,
      root,
      visualGroup,
      hitMesh,
      spinner: crystal,
      spinner2,
      rimLine: baseRing,
      beacon,
      phase: (seed % 1000) / 100,
      baseY: 0,
      labelOffsetY: -0.55,
      currentLift: 0,
      currentDim: 1,
    }
  }

  private createEdgeRecord(edge: Atlas3DEdgeInput, src: Atlas3DSiteInput, dst: Atlas3DSiteInput): EdgeObjectRecord {
    const start = new THREE.Vector3(src.x, src.terrain ? 0.35 : 0.45, src.z)
    const end = new THREE.Vector3(dst.x, dst.terrain ? 0.35 : 0.45, dst.z)
    const dist = start.distanceTo(end)
    const mid = start.clone().lerp(end, 0.5)
    mid.y += Math.min(3.4, Math.max(1.1, dist * 0.22))

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end)
    const tubeGeo = new THREE.TubeGeometry(curve, 32, edge.recommended ? 0.055 : 0.036, 6, false)
    const baseOpacity = edge.recommended ? 0.62 : 0.26
    const tubeMat = new THREE.MeshBasicMaterial({
      color: edge.recommended ? 0x7dd3fc : 0x6488b8,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const tube = new THREE.Mesh(tubeGeo, tubeMat)
    this.edgesGroup.add(tube)

    // 2 flowing light orbs along the arch to indicate prerequisite direction
    const orbs: { mesh: THREE.Mesh; offset: number }[] = []
    const orbCount = edge.recommended ? 3 : 2
    for (let i = 0; i < orbCount; i++) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(edge.recommended ? 0.11 : 0.08, 8, 8),
        new THREE.MeshBasicMaterial({
          color: edge.recommended ? 0xe0f2fe : 0x93c5fd,
          transparent: true,
          opacity: edge.recommended ? 0.95 : 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      this.edgesGroup.add(orb)
      orbs.push({ mesh: orb, offset: i / orbCount })
    }

    return { input: edge, curve, tubeMat, orbs, baseOpacity, currentOpacity: baseOpacity }
  }

  public zoomBy(delta: number) {
    this.distanceTarget = THREE.MathUtils.clamp(this.distanceTarget + delta, 9, 44)
  }

  public resetView() {
    this.panTarget.copy(this.defaultPan)
    this.distanceTarget = this.defaultDistance
    this.azimuthTarget = 0
    this.polarTarget = 0.86
  }

  public diveToSite(id: string, onDone: () => void) {
    const rec = this.siteRecords.get(id)
    if (!rec || this.reducedMotion) {
      onDone()
      return
    }
    this.diving = true
    this.panTarget.set(rec.input.x, 0, rec.input.z)
    this.distanceTarget = Math.max(8, this.distanceCurrent * 0.56)
    window.setTimeout(() => {
      if (!this.disposed) {
        this.diving = false
        onDone()
      }
    }, 240)
  }

  private updateHover(clientX: number, clientY: number) {
    if (this.dragging || this.diving) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false)
    const nextHover = hits.length > 0 ? (hits[0].object.userData.siteId as string) : null

    if (nextHover !== this.hoveredId) {
      this.hoveredId = nextHover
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
        this.updateHover(e.clientX, e.clientY)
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
        const moveX = (-dx * cos - dy * sin) * panScale
        const moveZ = (dx * sin - dy * cos) * panScale
        this.panTarget.x = THREE.MathUtils.clamp(this.panTarget.x + moveX, -28, 28)
        this.panTarget.z = THREE.MathUtils.clamp(this.panTarget.z + moveZ, -24, 24)
      } else if (this.dragging === 'orbit') {
        this.azimuthTarget -= dx * 0.0065
        this.polarTarget = THREE.MathUtils.clamp(this.polarTarget - dy * 0.0055, 0.45, 1.22)
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      const wasClick = this.dragging === 'pan' && this.movedDistance < 6 && Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) < 6
      this.dragging = null
      el.style.cursor = this.hoveredId ? 'pointer' : 'grab'
      if (wasClick) {
        this.updateHover(e.clientX, e.clientY)
        if (this.hoveredId) {
          this.onSelectSite(this.hoveredId)
        }
      }
    }

    const onPointerLeave = () => {
      if (!this.dragging) {
        this.hoveredId = null
        this.connectedIds.clear()
        this.connectedEdgeIds.clear()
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

    // Smooth sky & nebula biome color transition
    this.bgCurrent.lerp(this.bgTarget, 1 - Math.exp(-3.5 * dt))
    this.nebulaCurrent.lerp(this.nebulaTarget, 1 - Math.exp(-3.5 * dt))
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.bgCurrent)
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.color.copy(this.bgCurrent)
    for (const sp of this.nebulaSprites) sp.material.color.copy(this.nebulaCurrent)

    // Subtle ambient world motion
    if (!this.reducedMotion) {
      this.astrolabeGroup.rotation.y = t * 0.025
      if (this.deepStars) this.deepStars.rotation.y = t * 0.005
      if (this.stardustPoints) this.stardustPoints.rotation.y = -t * 0.015
    }

    // Animate sites + project 2D HTML labels
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    const proj = new THREE.Vector3()
    const labels: ProjectedLabel[] = []

    for (const rec of this.siteRecords.values()) {
      const isFocus = this.hoveredId === rec.input.id
      const isNeighbor = this.hoveredId !== null && this.connectedIds.has(rec.input.id)
      const isDimmed = this.hoveredId !== null && !isFocus && !isNeighbor

      const targetLift = isFocus ? 0.55 : isNeighbor ? 0.18 : 0
      rec.currentLift = THREE.MathUtils.lerp(rec.currentLift, targetLift, damp)
      const bob = this.reducedMotion ? 0 : Math.sin(t * 0.95 + rec.phase) * (rec.input.terrain ? 0.13 : 0.16)
      rec.visualGroup.position.y = rec.baseY + rec.currentLift + bob

      if (!this.reducedMotion) {
        if (rec.spinner) {
          rec.spinner.rotation.y += dt * (rec.input.terrain ? 0.55 : 0.9)
          if (rec.input.biome === 'astral' && rec.input.terrain) rec.spinner.rotation.x += dt * 0.3
        }
        if (rec.spinner2) {
          rec.spinner2.rotation.z -= dt * 0.45
          rec.spinner2.rotation.y -= dt * 0.35
        }
        if (rec.fogGroup) {
          rec.fogGroup.rotation.y = t * 0.08 + rec.phase
        }
      }
      if (rec.beacon) {
        const mat = rec.beacon.material as THREE.MeshBasicMaterial
        mat.opacity = 0.14 + Math.sin(t * 2.2 + rec.phase) * 0.06
      }

      // Project label anchor below the 3D island/crystal
      proj.set(rec.input.x, rec.labelOffsetY + rec.currentLift * 0.5, rec.input.z + (rec.input.terrain ? 1.85 : 0.95))
      proj.project(this.camera)
      const visible = proj.z < 1 && proj.x > -1.25 && proj.x < 1.25 && proj.y > -1.25 && proj.y < 1.25
      labels.push({
        id: rec.input.id,
        x: (proj.x * 0.5 + 0.5) * width,
        y: (-proj.y * 0.5 + 0.5) * height,
        visible,
        spotlight: !this.hoveredId ? null : isFocus ? 'focus' : isNeighbor ? 'neighbor' : 'dimmed',
      })
    }

    // Animate 3D arched leyline bridges & traveling energy orbs
    for (const edge of this.edgeRecords) {
      const isHot = this.hoveredId !== null && this.connectedEdgeIds.has(edge.input.id)
      const isDim = this.hoveredId !== null && !isHot
      const targetOp = isHot ? 0.95 : isDim ? 0.08 : edge.baseOpacity
      edge.currentOpacity = THREE.MathUtils.lerp(edge.currentOpacity, targetOp, damp)
      edge.tubeMat.opacity = edge.currentOpacity
      edge.tubeMat.color.setHex(isHot ? 0xbae6fd : edge.input.recommended ? 0x7dd3fc : 0x6488b8)

      const speed = isHot ? 0.42 : edge.input.recommended ? 0.26 : 0.15
      for (const orb of edge.orbs) {
        const u = (t * speed + orb.offset) % 1
        edge.curve.getPoint(u, orb.mesh.position)
        orb.mesh.visible = !isDim
      }
    }

    this.renderer.render(this.scene, this.camera)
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
    this.clearGroup(this.astrolabeGroup)
    for (const sp of this.nebulaSprites) sp.material.dispose()
    this.deepStars?.geometry.dispose()
    ;(this.deepStars?.material as THREE.Material | undefined)?.dispose()
    this.stardustPoints?.geometry.dispose()
    ;(this.stardustPoints?.material as THREE.Material | undefined)?.dispose()
    this.glowTex.dispose()
    this.cloudTex.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement)
    }
  }
}
