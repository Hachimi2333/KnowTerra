import * as THREE from 'three'
import type { AtlasBiome } from './atlas-biomes'
import { assignMapRecipes, buildModularContinent, KIT_PALETTES, type ContinentRecipe } from './continent-kit'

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
  recipe?: Partial<ContinentRecipe>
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

interface BiomeSkyPalette {
  zenith: number
  midSky: number
  horizon: number
  nadir: number
  sunColor: number
  cloudA: number
  cloudB: number
}

// Teyvat Dawn / Golden-Hour luminous atmospheric palettes per biome
const SKY_PALETTES: Record<AtlasBiome, BiomeSkyPalette> = {
  anemo: {
    zenith: 0x164e78,
    midSky: 0x3b8eb5,
    horizon: 0xf4cfa0,
    nadir: 0x1a4a63,
    sunColor: 0xfff0c8,
    cloudA: 0x2c6f8c,
    cloudB: 0xfbe5c0,
  },
  geo: {
    zenith: 0x234470,
    midSky: 0x5c85ad,
    horizon: 0xf7c582,
    nadir: 0x2a3d59,
    sunColor: 0xffe4a8,
    cloudA: 0x4b6482,
    cloudB: 0xffdfa8,
  },
  electro: {
    zenith: 0x252d6b,
    midSky: 0x585ca6,
    horizon: 0xebb8b2,
    nadir: 0x212754,
    sunColor: 0xffe2d6,
    cloudA: 0x3e4178,
    cloudB: 0xf5d0cc,
  },
  hydro: {
    zenith: 0x12487f,
    midSky: 0x3689c4,
    horizon: 0xecd9b2,
    nadir: 0x143e69,
    sunColor: 0xfff5d6,
    cloudA: 0x246599,
    cloudB: 0xf7ecd2,
  },
  pyro: {
    zenith: 0x2d3566,
    midSky: 0x6e6494,
    horizon: 0xf7b07e,
    nadir: 0x2e294a,
    sunColor: 0xffd7a3,
    cloudA: 0x57486e,
    cloudB: 0xffcfa3,
  },
  astral: {
    zenith: 0x183f73,
    midSky: 0x3d7fb8,
    horizon: 0xf2cca0,
    nadir: 0x1a3860,
    sunColor: 0xffefc9,
    cloudA: 0x2b5d8f,
    cloudB: 0xfbe3be,
  },
}

const TEYVAT_SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const TEYVAT_SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenith;
  uniform vec3 uMidSky;
  uniform vec3 uHorizon;
  uniform vec3 uNadir;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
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

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.06 + vec3(0.17, -0.11, 0.23);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    vec3 sun = normalize(uSunDir);
    float y = d.y;

    // 1. Painterly 4-zone vertical atmospheric gradient (calibrated for 48-deg aerial camera)
    // Smoothly shifts from luminous ocean-azure nadir -> warm golden-peach horizon -> airy midSky -> cerulean zenith
    vec3 lowerCol = mix(uNadir, mix(uMidSky, uHorizon, 0.58), smoothstep(-0.82, -0.14, y));
    vec3 upperCol = mix(uMidSky, uZenith, smoothstep(0.06, 0.68, y));
    vec3 sky = mix(lowerCol, upperCol, smoothstep(-0.18, 0.18, y));

    // Warm golden-hour horizon bloom band (sits right at the upper horizon when viewing islands)
    float horizonBand = exp(-pow((y + 0.05) * 4.2, 2.0));
    sky = mix(sky, uHorizon, horizonBand * 0.72);

    // 2. Directional sun scattering & golden-hour atmospheric halo
    float sunDot = max(dot(d, sun), 0.0);
    float sunHalo = pow(sunDot, 5.0) * 0.36 + pow(sunDot, 28.0) * 0.42;
    float sunDisk = smoothstep(0.9965, 0.9992, sunDot) * 0.85;
    sky += uSunColor * (sunHalo * (0.45 + horizonBand * 0.75) + sunDisk);

    // 3. High-altitude painted cirrus & distant cloud-bank veil
    vec3 cirrusPos = vec3(d.x * 2.6, d.y * 6.5, d.z * 2.6) + vec3(uTime * 0.008, 0.0, -uTime * 0.005);
    float cirrusN = fbm3(cirrusPos);
    float cirrusMask = smoothstep(0.46, 0.82, cirrusN) * smoothstep(-0.34, -0.02, y) * (1.0 - smoothstep(0.18, 0.62, y));
    vec3 cirrusTint = mix(mix(uMidSky, vec3(0.96, 0.97, 1.0), 0.55), uSunColor, 0.38 + pow(sunDot, 3.0) * 0.45);
    sky = mix(sky, cirrusTint, cirrusMask * 0.46);

    // 4. Lower-hemisphere sunlit cloud-abyss depth (eliminates flat void beneath islands)
    vec3 abyssPos = vec3(d.x * 3.4, d.y * 2.2, d.z * 3.4) + vec3(-uTime * 0.006, 0.0, uTime * 0.005);
    float abyssN = fbm3(abyssPos);
    float abyssMask = smoothstep(-0.10, -0.58, y);
    vec3 abyssHighlight = mix(uMidSky, uHorizon, 0.22 + pow(sunDot, 2.0) * 0.25);
    sky = mix(sky, abyssHighlight, smoothstep(0.42, 0.84, abyssN) * abyssMask * 0.30);

    // 5. Subtle sky-ribbon glow (soft dawn light-veil sweeping across upper sky)
    float ribbon = exp(-abs(d.y * 3.2 - sin(d.x * 2.4 + d.z * 1.8) * 0.28 - 0.16) * 4.5);
    sky += mix(uHorizon, uSunColor, 0.5) * ribbon * smoothstep(0.38, 0.80, cirrusN) * 0.14;

    gl_FragColor = vec4(sky, 1.0);
  }
`

const CLOUD_SEA_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const CLOUD_SEA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCloudA;
  uniform vec3 uCloudB;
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
    float a = 0.56;
    for (int i = 0; i < 2; i++) {
      v += a * noise2(p);
      p = p * 2.08 + vec2(1.7, 9.2);
      a *= 0.45;
    }
    return v;
  }

  void main() {
    vec2 pos = vWorldPos.xz;
    float dist = length(pos);
    // Feather completely to zero well inside the 220x220 plane -> ZERO seam from any angle
    float radialFade = 1.0 - smoothstep(10.0, 42.0, dist);
    if (radialFade <= 0.002) discard;

    vec2 flow = pos * 0.056 + vec2(uTime * 0.014, -uTime * 0.009);
    float clouds = smoothstep(0.24, 0.84, fbm2(flow));
    vec3 col = mix(uCloudA, uCloudB, clouds * 0.42);
    float alpha = clouds * 0.26 * radialFade * radialFade * radialFade;
    gl_FragColor = vec4(col, alpha);
  }
`

function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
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

function createRadialGlowTexture(size = 128, innerAlpha = 0.85, midAlpha = 0.25): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, `rgba(255,255,255,${innerAlpha})`)
  grad.addColorStop(0.4, `rgba(215,235,255,${midAlpha})`)
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function createStarFlareTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const cx = 64, cy = 64
  // Soft central halo
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 48)
  g.addColorStop(0, 'rgba(255,255,255,0.92)')
  g.addColorStop(0.28, 'rgba(205,235,255,0.34)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  // Crisp 4-point cross starlight rays
  ctx.fillStyle = 'rgba(235,248,255,0.75)'
  ctx.beginPath()
  ctx.moveTo(cx, 6); ctx.lineTo(cx + 3.5, cy - 3.5); ctx.lineTo(122, cy)
  ctx.lineTo(cx + 3.5, cy + 3.5); ctx.lineTo(cx, 122); ctx.lineTo(cx - 3.5, cy + 3.5)
  ctx.lineTo(6, cy); ctx.lineTo(cx - 3.5, cy - 3.5); ctx.closePath()
  ctx.fill()
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function createSoftBeaconTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const hGrad = ctx.createLinearGradient(0, 0, 64, 0)
  hGrad.addColorStop(0, 'rgba(255,255,255,0)')
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)')
  hGrad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = hGrad
  ctx.fillRect(0, 0, 64, 256)

  ctx.globalCompositeOperation = 'destination-in'
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256)
  vGrad.addColorStop(0, 'rgba(255,255,255,0)')
  vGrad.addColorStop(0.35, 'rgba(255,255,255,0.2)')
  vGrad.addColorStop(0.84, 'rgba(255,255,255,0.62)')
  vGrad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = vGrad
  ctx.fillRect(0, 0, 64, 256)

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function createCrescentMoonTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const cy = size / 2
  const r = size * 0.24

  // Soft outer atmospheric halo
  const halo = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, size * 0.48)
  halo.addColorStop(0, 'rgba(255, 246, 224, 0.34)')
  halo.addColorStop(0.5, 'rgba(195, 228, 255, 0.12)')
  halo.addColorStop(1, 'rgba(195, 228, 255, 0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, size, size)

  // Crescent body drawn on an offscreen canvas so shadow cutout is razor-clean
  const moonCanvas = document.createElement('canvas')
  moonCanvas.width = size
  moonCanvas.height = size
  const mctx = moonCanvas.getContext('2d')!
  const diskGrad = mctx.createRadialGradient(cx - r * 0.3, cy - r * 0.25, r * 0.1, cx, cy, r)
  diskGrad.addColorStop(0, 'rgba(255, 252, 240, 0.96)')
  diskGrad.addColorStop(0.7, 'rgba(235, 244, 255, 0.85)')
  diskGrad.addColorStop(1, 'rgba(198, 224, 252, 0.72)')
  mctx.fillStyle = diskGrad
  mctx.beginPath()
  mctx.arc(cx, cy, r, 0, Math.PI * 2)
  mctx.fill()

  mctx.globalCompositeOperation = 'destination-out'
  mctx.beginPath()
  mctx.arc(cx + r * 0.44, cy - r * 0.22, r * 0.88, 0, Math.PI * 2)
  mctx.fill()

  ctx.drawImage(moonCanvas, 0, 0)

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

interface SiteObjectRecord {
  input: Atlas3DSiteInput
  root: THREE.Group
  visualGroup: THREE.Group
  hitMesh: THREE.Mesh
  spinners: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }[]
  orbiters: { obj: THREE.Object3D; angle: number; radius: number; y: number; speed: number }[]
  fogGroup?: THREE.Group
  beaconSprite?: THREE.Sprite
  phase: number
  labelOffsetY: number
  currentLift: number
  riseDelay: number
}

interface EdgeObjectRecord {
  input: Atlas3DEdgeInput
  curve: THREE.QuadraticBezierCurve3
  tubeMat: THREE.MeshBasicMaterial
  orbs: { mesh: THREE.Sprite; offset: number }[]
  baseOpacity: number
  currentOpacity: number
}

export class Atlas3DEngine {
  private container: HTMLElement
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private glowTex: THREE.CanvasTexture
  private haloTex: THREE.CanvasTexture
  private flareTex: THREE.CanvasTexture
  private cloudTex: THREE.CanvasTexture
  private beaconTex: THREE.CanvasTexture

  private nebulaMat: THREE.ShaderMaterial
  private cloudSeaMat: THREE.ShaderMaterial
  private sitesGroup = new THREE.Group()
  private edgesGroup = new THREE.Group()
  private stardustPoints: THREE.Points | null = null
  private deepStars: THREE.Points | null = null
  private celestiaGroup: THREE.Group | null = null
  private celestiaRings: THREE.Mesh[] = []
  private celestiaShards: { mesh: THREE.Mesh; baseY: number; phase: number; speed: number }[] = []

  private siteRecords = new Map<string, SiteObjectRecord>()
  private edgeRecords: EdgeObjectRecord[] = []
  private hitMeshes: THREE.Mesh[] = []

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

  private skyZenithCurrent = new THREE.Color(SKY_PALETTES.astral.zenith)
  private skyZenithTarget = new THREE.Color(SKY_PALETTES.astral.zenith)
  private skyMidCurrent = new THREE.Color(SKY_PALETTES.astral.midSky)
  private skyMidTarget = new THREE.Color(SKY_PALETTES.astral.midSky)
  private skyHorizonCurrent = new THREE.Color(SKY_PALETTES.astral.horizon)
  private skyHorizonTarget = new THREE.Color(SKY_PALETTES.astral.horizon)
  private skyNadirCurrent = new THREE.Color(SKY_PALETTES.astral.nadir)
  private skyNadirTarget = new THREE.Color(SKY_PALETTES.astral.nadir)
  private sunColorCurrent = new THREE.Color(SKY_PALETTES.astral.sunColor)
  private sunColorTarget = new THREE.Color(SKY_PALETTES.astral.sunColor)
  private cloudACurrent = new THREE.Color(SKY_PALETTES.astral.cloudA)
  private cloudATarget = new THREE.Color(SKY_PALETTES.astral.cloudA)
  private cloudBCurrent = new THREE.Color(SKY_PALETTES.astral.cloudB)
  private cloudBTarget = new THREE.Color(SKY_PALETTES.astral.cloudB)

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

    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 320)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.04
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    container.appendChild(this.renderer.domElement)

    this.glowTex = createRadialGlowTexture(64, 0.9, 0.3)
    this.haloTex = createRadialGlowTexture(128, 0.42, 0.14)
    this.flareTex = createStarFlareTexture()
    this.cloudTex = createRadialGlowTexture(128, 0.45, 0.14)
    this.beaconTex = createSoftBeaconTexture()

    // Golden-hour Teyvat lighting (warm key sunlight + luminous sky hemisphere + cool azure rim)
    this.scene.add(new THREE.HemisphereLight(0xdceeff, 0x3f5e80, 1.05))
    const keyLight = new THREE.DirectionalLight(0xffecd0, 1.45)
    keyLight.position.set(18, 24, -18)
    this.scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x82c8ff, 0.72)
    rimLight.position.set(-18, 12, 16)
    this.scene.add(rimLight)

    // Layer 1: 360° Teyvat Dawn / Golden-Hour Atmospheric Sky Dome
    this.nebulaMat = new THREE.ShaderMaterial({
      vertexShader: TEYVAT_SKY_VERT,
      fragmentShader: TEYVAT_SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uZenith: { value: this.skyZenithCurrent.clone() },
        uMidSky: { value: this.skyMidCurrent.clone() },
        uHorizon: { value: this.skyHorizonCurrent.clone() },
        uNadir: { value: this.skyNadirCurrent.clone() },
        uSunColor: { value: this.sunColorCurrent.clone() },
        uSunDir: { value: new THREE.Vector3(0.56, 0.14, -0.82).normalize() },
      },
    })
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), this.nebulaMat))

    // 2. Smooth Radial-Faded Cloud Sea (ZERO horizon seam)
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
    const cloudPlane = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), this.cloudSeaMat)
    cloudPlane.rotation.x = -Math.PI / 2
    cloudPlane.position.y = -4.2
    this.scene.add(cloudPlane)

    this.buildCelestialLandmarks()
    this.buildStarsAndDust()
    this.scene.add(this.edgesGroup)
    this.scene.add(this.sitesGroup)

    this.bindEvents()
    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(container)

    this.animate()
  }

  private buildCelestialLandmarks() {
    // Layer 2: Distant Celestia Sky-Citadel (upper-left golden-hour anchor) + Pale Crescent Moon
    const citadel = new THREE.Group()
    citadel.position.set(-46, 8.5, -86)
    citadel.scale.setScalar(1.18)

    // Aerial-perspective sunlit silhouette materials (soft blue-lavender mist + warm ivory rim)
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x6f8fb5,
      emissive: 0x3b5878,
      emissiveIntensity: 0.42,
      roughness: 0.84,
      metalness: 0.08,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    })
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xe8edf7,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.28,
      roughness: 0.62,
      metalness: 0.14,
      transparent: true,
      opacity: 0.88,
    })
    const goldRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe2a8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    // 1. Inverted tapered sky-island cliff base
    const mainBase = new THREE.Mesh(new THREE.ConeGeometry(7.6, 11.5, 10), rockMat)
    mainBase.rotation.x = Math.PI
    mainBase.position.y = -5.6
    citadel.add(mainBase)

    const upperDeck = new THREE.Mesh(new THREE.CylinderGeometry(8.1, 7.2, 1.3, 12), marbleMat)
    upperDeck.position.y = 0.6
    citadel.add(upperDeck)

    const innerTier = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 6.2, 1.8, 12), marbleMat)
    innerTier.position.y = 2.0
    citadel.add(innerTier)

    // 2. Central cathedral spire + flanking sanctuary towers
    const spireBody = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 2.3, 9.5, 8), marbleMat)
    spireBody.position.y = 7.4
    citadel.add(spireBody)

    const spireTip = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.2, 8), marbleMat)
    spireTip.position.y = 14.7
    citadel.add(spireTip)

    const towerConfigs: [number, number, number, number][] = [
      [-4.2, 1.4, 5.6, 0.72],
      [4.0, -1.6, 6.4, 0.78],
      [-2.1, -3.5, 4.4, 0.56],
      [2.5, 3.2, 4.2, 0.54],
    ]
    for (const [tx, tz, th, tr] of towerConfigs) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.75, tr, th, 8), marbleMat)
      tower.position.set(tx, 1.2 + th / 2, tz)
      citadel.add(tower)
      const cap = new THREE.Mesh(new THREE.ConeGeometry(tr * 0.9, th * 0.42, 8), marbleMat)
      cap.position.set(tx, 1.2 + th + th * 0.21, tz)
      citadel.add(cap)
    }

    // 3. Delicate flying-buttress halo arches + slow-rotating celestial rings
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(11.6, 0.14, 10, 72), goldRingMat)
    outerRing.rotation.set(Math.PI * 0.42, 0.22, 0.18)
    outerRing.position.y = 4.6
    citadel.add(outerRing)
    this.celestiaRings.push(outerRing)

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.11, 8, 56), goldRingMat.clone())
    ;(innerRing.material as THREE.MeshBasicMaterial).opacity = 0.52
    innerRing.rotation.set(Math.PI * 0.55, -0.35, -0.22)
    innerRing.position.y = 9.2
    citadel.add(innerRing)
    this.celestiaRings.push(innerRing)

    // 4. Satellite floating rock shards orbiting the citadel
    const shardSpecs: [number, number, number, number][] = [
      [-11.8, -1.2, 3.2, 1.5],
      [11.4, 1.6, -2.5, 1.7],
      [7.8, -4.6, 6.2, 1.15],
      [-8.5, -5.8, -5.0, 1.25],
    ]
    shardSpecs.forEach(([sx, sy, sz, sc], idx) => {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(sc, 0), rockMat)
      shard.scale.set(1.0, 1.45, 0.85)
      shard.position.set(sx, sy, sz)
      citadel.add(shard)
      this.celestiaShards.push({ mesh: shard, baseY: sy, phase: idx * 1.6, speed: 0.45 + idx * 0.12 })
    })

    // 5. Soft backlit golden-hour aura + cloud collar around the island base
    const auraSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.haloTex,
      color: 0xffe9bf,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }))
    auraSprite.position.set(0, 5.5, -2.0)
    auraSprite.scale.set(42, 34, 1)
    citadel.add(auraSprite)

    const collarCloud = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.cloudTex,
      color: 0xf7e6cc,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }))
    collarCloud.position.set(0, -4.2, 1.2)
    collarCloud.scale.set(30, 10.5, 1)
    citadel.add(collarCloud)

    this.celestiaGroup = citadel
    this.scene.add(citadel)

    // Opposite-sky pale crescent moon (gives poetic focal point when orbiting 180°)
    const moonTex = createCrescentMoonTexture(256)
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }))
    moon.position.set(54, 24, 78)
    moon.scale.set(18, 18, 1)
    this.scene.add(moon)
  }

  private buildStarsAndDust() {
    const rng = mulberry32(0x71c33)
    const starCount = 2200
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
      const b = 0.35 + rng() * 0.55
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
        size: 0.45,
        map: this.glowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.scene.add(this.deepStars)

    const dustCount = 200
    const dustPos = new Float32Array(dustCount * 3)
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rng() - 0.5) * 48
      dustPos[i * 3 + 1] = -3.2 + rng() * 10
      dustPos[i * 3 + 2] = (rng() - 0.5) * 40
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
    this.stardustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        size: 0.2,
        map: this.glowTex,
        color: 0xcbe4ff,
        transparent: true,
        opacity: 0.42,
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
    const pal = SKY_PALETTES[biome]
    this.skyZenithTarget.setHex(pal.zenith)
    this.skyMidTarget.setHex(pal.midSky)
    this.skyHorizonTarget.setHex(pal.horizon)
    this.skyNadirTarget.setHex(pal.nadir)
    this.sunColorTarget.setHex(pal.sunColor)
    this.cloudATarget.setHex(pal.cloudA)
    this.cloudBTarget.setHex(pal.cloudB)

    this.clearGroup(this.sitesGroup)
    this.clearGroup(this.edgesGroup)
    this.siteRecords.clear()
    this.edgeRecords = []
    this.hitMeshes = []
    this.rayHoverId = null
    this.externalHoverId = null
    this.syncHoverState()

    const continentIndices = sites.filter(s => s.terrain).length
    const uniqueRecipes = continentIndices > 0
      ? assignMapRecipes(hashSeed(sites.map(s => s.id).join('|') + ':' + biome), continentIndices)
      : []
    let continentCursor = 0

    sites.forEach((site, idx) => {
      const autoRecipe = site.terrain ? uniqueRecipes[continentCursor++] : undefined
      const record = site.terrain
        ? this.createModularContinentRecord(site, idx, autoRecipe)
        : this.createConstellationNodeRecord(site, idx)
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
        const pad = s.terrain ? 4.2 : 2.2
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
      this.defaultDistance = THREE.MathUtils.clamp(span * 1.24, 13.5, 31)

      if (transition !== 'none') {
        this.worldEnterTime = this.clock.elapsedTime
        this.panTarget.copy(this.defaultPan)
        this.panCurrent.copy(this.defaultPan)
        this.distanceTarget = this.defaultDistance
        this.azimuthTarget = 0
        this.polarTarget = 0.84
        this.distanceCurrent = transition === 'dive' ? this.defaultDistance * 1.32 : this.defaultDistance * 0.76
      }
    }
  }

  private createModularContinentRecord(site: Atlas3DSiteInput, index: number, autoRecipe?: ContinentRecipe): SiteObjectRecord {
    const seed = hashSeed(site.id + ':' + site.biome)
    const root = new THREE.Group()
    root.position.set(site.x, 0, site.z)

    const visualGroup = new THREE.Group()
    root.add(visualGroup)

    const mergedRecipe = autoRecipe ? { ...autoRecipe, ...site.recipe } : site.recipe
    const built = buildModularContinent(seed, site.biome, site.status, this.cloudTex, this.glowTex, mergedRecipe)
    visualGroup.add(built.group)

    let beaconSprite: THREE.Sprite | undefined
    if (site.next) {
      beaconSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.beaconTex,
        color: KIT_PALETTES[site.biome].accent,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }))
      beaconSprite.position.set(0, 3.8, 0)
      beaconSprite.scale.set(1.9, 5.2, 1)
      visualGroup.add(beaconSprite)
    }

    let fogGroup: THREE.Group | undefined
    if (site.status === 'unseen') {
      fogGroup = new THREE.Group()
      const rng = mulberry32(seed ^ 0x9999)
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2 + rng() * 0.4
        const dist = 1.0 + rng() * 1.2
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.cloudTex,
          color: 0xa2bddc,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        }))
        puff.position.set(Math.cos(angle) * dist, 1.45 + rng() * 0.5, Math.sin(angle) * dist)
        const sc = 2.8 + rng() * 1.0
        puff.scale.set(sc, sc * 0.58, 1)
        fogGroup.add(puff)
      }
      visualGroup.add(fogGroup)
    }

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.0, 4.4, 16),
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
      spinners: built.spinners,
      orbiters: built.orbiters,
      fogGroup,
      beaconSprite,
      phase: (seed % 1000) / 100,
      labelOffsetY: -1.45,
      currentLift: 0,
      riseDelay: index * 0.045,
    }
  }

  /**
   * Precision Constellation Astrolabe Node (Honkai: Star Rail / Observatory aesthetic):
   * Warm restrained pearl star-core + ultra-fine horizontal metallic astrolabe rings with cardinal ticks.
   * ZERO overexposure, ZERO vertical clipping!
   */
  private createConstellationNodeRecord(site: Atlas3DSiteInput, index: number): SiteObjectRecord {
    const seed = hashSeed(site.id)
    const root = new THREE.Group()
    root.position.set(site.x, 0, site.z)

    const visualGroup = new THREE.Group()
    root.add(visualGroup)

    const coreColor = site.status === 'complete' ? 0x34d399
      : site.status === 'explored' ? 0x7dd3fc
      : site.status === 'active' ? 0x93c5fd
      : 0x94a8c4
    const metalColor = site.weakCount > 0 ? 0xeab354 : site.status === 'complete' ? 0x6ee7b7 : 0xd6c396

    // 1. Jewel-like dual-layer celestial star-core (inner faceted diamond + outer translucent crystal cage + 4-point star flare)
    const coreDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: coreColor,
        emissiveIntensity: site.status === 'unseen' ? 0.35 : site.status === 'complete' ? 0.85 : 0.65,
        roughness: 0.14,
        metalness: 0.3,
        flatShading: true,
      }),
    )
    coreDiamond.scale.set(0.85, 1.25, 0.85)
    coreDiamond.position.y = 0.65
    visualGroup.add(coreDiamond)

    const crystalShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.48, 0),
      new THREE.MeshStandardMaterial({
        color: coreColor,
        emissive: coreColor,
        emissiveIntensity: 0.2,
        roughness: 0.15,
        metalness: 0.5,
        transparent: true,
        opacity: 0.34,
        flatShading: true,
      }),
    )
    crystalShell.position.y = 0.65
    visualGroup.add(crystalShell)

    // Delicate 4-point cross starlight flare sprite
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.flareTex,
      color: coreColor,
      transparent: true,
      opacity: site.status === 'unseen' ? 0.35 : 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }))
    flare.position.y = 0.65
    flare.scale.set(2.1, 2.1, 1)
    visualGroup.add(flare)

    // 2. Precision metallic astrolabe rings strictly in the horizontal XZ plane (rotate ONLY around Z!)
    const metalMat = new THREE.MeshStandardMaterial({
      color: metalColor,
      emissive: metalColor,
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.85,
    })

    const innerRingGroup = new THREE.Group()
    innerRingGroup.position.y = 0.65
    innerRingGroup.rotation.x = Math.PI / 2
    innerRingGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.022, 8, 56), metalMat))
    // 4 precision cardinal dial ticks
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.02), metalMat)
      tick.position.set(Math.cos(a) * 0.82, Math.sin(a) * 0.82, 0)
      tick.rotation.z = a
      innerRingGroup.add(tick)
    }
    visualGroup.add(innerRingGroup)

    const outerRingGroup = new THREE.Group()
    outerRingGroup.position.y = 0.65
    outerRingGroup.rotation.x = Math.PI / 2
    outerRingGroup.add(new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.016, 8, 64),
      new THREE.MeshBasicMaterial({
        color: site.weakCount > 0 ? 0xf59e0b : coreColor,
        transparent: true,
        opacity: site.status === 'unseen' ? 0.3 : 0.62,
      }),
    ))
    // 12 fine astronomical degree ticks around outer ring
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.015), metalMat)
      dot.position.set(Math.cos(a) * 1.22, Math.sin(a) * 1.22, 0)
      dot.rotation.z = a
      outerRingGroup.add(dot)
    }
    visualGroup.add(outerRingGroup)

    // Soft upward-feathered light-veil for recommended next stop (ZERO flat cut top)
    let beaconSprite: THREE.Sprite | undefined
    if (site.next) {
      beaconSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.beaconTex,
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }))
      beaconSprite.position.set(0, 2.75, 0)
      beaconSprite.scale.set(1.3, 4.0, 1)
      visualGroup.add(beaconSprite)
    }

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 2.4, 16),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    hitMesh.position.y = 0.7
    hitMesh.userData.siteId = site.id
    root.add(hitMesh)

    return {
      input: site,
      root,
      visualGroup,
      hitMesh,
      // Strictly rotate horizontal rings around their local Z axis + gently spin faceted star core
      spinners: [
        { obj: coreDiamond, axis: 'y', speed: 0.72 },
        { obj: crystalShell, axis: 'y', speed: -0.35 },
        { obj: innerRingGroup, axis: 'z', speed: 0.28 },
        { obj: outerRingGroup, axis: 'z', speed: -0.16 },
      ],
      orbiters: [],
      beaconSprite,
      phase: (seed % 1000) / 100,
      labelOffsetY: -0.45,
      currentLift: 0,
      riseDelay: index * 0.05,
    }
  }

  private createEdgeRecord(edge: Atlas3DEdgeInput, src: Atlas3DSiteInput, dst: Atlas3DSiteInput): EdgeObjectRecord {
    const start = new THREE.Vector3(src.x, src.terrain ? 0.35 : 0.65, src.z)
    const end = new THREE.Vector3(dst.x, dst.terrain ? 0.35 : 0.65, dst.z)
    const dist = start.distanceTo(end)
    const mid = start.clone().lerp(end, 0.5)
    mid.y += src.terrain ? Math.min(3.5, Math.max(1.2, dist * 0.2)) : Math.min(1.6, Math.max(0.45, dist * 0.1))

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end)
    const tubeGeo = new THREE.TubeGeometry(curve, 36, edge.recommended ? 0.036 : 0.022, 6, false)
    const baseOpacity = edge.recommended ? 0.62 : 0.28
    const tubeMat = new THREE.MeshBasicMaterial({
      color: edge.recommended ? 0x93c5fd : 0x7292bf,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.edgesGroup.add(new THREE.Mesh(tubeGeo, tubeMat))

    const orbs: { mesh: THREE.Sprite; offset: number }[] = []
    const orbCount = edge.recommended ? 3 : 2
    for (let i = 0; i < orbCount; i++) {
      const orb = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex,
        color: edge.recommended ? 0xe0f2fe : 0x93c5fd,
        transparent: true,
        opacity: edge.recommended ? 0.85 : 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }))
      const sz = edge.recommended ? 0.38 : 0.28
      orb.scale.set(sz, sz, 1)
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
    this.distanceTarget = THREE.MathUtils.clamp(this.distanceTarget + delta, 8.5, 42)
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
    this.distanceTarget = Math.min(40, this.distanceCurrent * 1.44)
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
    }, 150)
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
        this.azimuthTarget -= dx * 0.006
        this.polarTarget = THREE.MathUtils.clamp(this.polarTarget - dy * 0.005, 0.45, 1.18)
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
  }

  private animate = () => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.animate)

    const dt = Math.min(0.05, this.clock.getDelta())
    const t = this.clock.elapsedTime
    const damp = 1 - Math.exp(-8.5 * dt)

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

    const colorDamp = 1 - Math.exp(-3.2 * dt)
    this.skyZenithCurrent.lerp(this.skyZenithTarget, colorDamp)
    this.skyMidCurrent.lerp(this.skyMidTarget, colorDamp)
    this.skyHorizonCurrent.lerp(this.skyHorizonTarget, colorDamp)
    this.skyNadirCurrent.lerp(this.skyNadirTarget, colorDamp)
    this.sunColorCurrent.lerp(this.sunColorTarget, colorDamp)
    this.cloudACurrent.lerp(this.cloudATarget, colorDamp)
    this.cloudBCurrent.lerp(this.cloudBTarget, colorDamp)

    this.nebulaMat.uniforms.uTime.value = this.reducedMotion ? 0 : t
    this.nebulaMat.uniforms.uZenith.value.copy(this.skyZenithCurrent)
    this.nebulaMat.uniforms.uMidSky.value.copy(this.skyMidCurrent)
    this.nebulaMat.uniforms.uHorizon.value.copy(this.skyHorizonCurrent)
    this.nebulaMat.uniforms.uNadir.value.copy(this.skyNadirCurrent)
    this.nebulaMat.uniforms.uSunColor.value.copy(this.sunColorCurrent)

    this.cloudSeaMat.uniforms.uTime.value = this.reducedMotion ? 0 : t
    this.cloudSeaMat.uniforms.uCloudA.value.copy(this.cloudACurrent)
    this.cloudSeaMat.uniforms.uCloudB.value.copy(this.cloudBCurrent)

    if (!this.reducedMotion) {
      if (this.celestiaGroup) {
        this.celestiaGroup.position.y = 8.5 + Math.sin(t * 0.28) * 0.55
      }
      this.celestiaRings.forEach((ring, i) => {
        ring.rotation.z += dt * (i === 0 ? 0.045 : -0.075)
      })
      for (const s of this.celestiaShards) {
        s.mesh.position.y = s.baseY + Math.sin(t * s.speed + s.phase) * 0.45
        s.mesh.rotation.y += dt * 0.14
      }
      if (this.deepStars) this.deepStars.rotation.y = t * 0.004
      if (this.stardustPoints) this.stardustPoints.rotation.y = -t * 0.011
    }

    const width = this.container.clientWidth
    const height = this.container.clientHeight
    const proj = new THREE.Vector3()
    const worldAnchor = new THREE.Vector3()
    const labels: ProjectedLabel[] = []
    const sinceEnter = t - this.worldEnterTime

    for (const rec of this.siteRecords.values()) {
      const isFocus = this.activeHoverId === rec.input.id
      const isNeighbor = this.activeHoverId !== null && this.connectedIds.has(rec.input.id)

      const rawRise = this.reducedMotion ? 1 : THREE.MathUtils.clamp((sinceEnter - rec.riseDelay) / 0.45, 0, 1)
      const riseEase = 1 - Math.pow(1 - rawRise, 3)
      const riseOffsetY = (1 - riseEase) * -2.2
      const riseScale = 0.76 + 0.24 * riseEase
      rec.visualGroup.scale.setScalar(riseScale)

      const targetLift = isFocus ? 0.52 : isNeighbor ? 0.16 : 0
      rec.currentLift = THREE.MathUtils.lerp(rec.currentLift, targetLift, damp)
      const bob = this.reducedMotion ? 0 : Math.sin(t * 0.9 + rec.phase) * (rec.input.terrain ? 0.12 : 0.14)
      rec.visualGroup.position.y = riseOffsetY + rec.currentLift + bob

      if (!this.reducedMotion) {
        for (const s of rec.spinners) s.obj.rotation[s.axis] += dt * s.speed
        for (const o of rec.orbiters) {
          const a = o.angle + t * o.speed
          o.obj.position.set(Math.cos(a) * o.radius, o.y + Math.sin(t * 1.1 + a) * 0.12, Math.sin(a) * o.radius)
        }
        if (rec.fogGroup) rec.fogGroup.rotation.y = t * 0.06 + rec.phase
      }
      if (rec.beaconSprite) {
        rec.beaconSprite.material.opacity = 0.3 + Math.sin(t * 2.0 + rec.phase) * 0.08
      }

      worldAnchor.set(rec.input.x, rec.labelOffsetY + rec.currentLift * 0.4 + riseOffsetY, rec.input.z + (rec.input.terrain ? 2.15 : 1.05))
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
      const targetOp = isHot ? 0.88 : isDim ? 0.08 : edge.baseOpacity
      edge.currentOpacity = THREE.MathUtils.lerp(edge.currentOpacity, targetOp, damp)
      edge.tubeMat.opacity = edge.currentOpacity
      edge.tubeMat.color.setHex(isHot ? 0xe0f2fe : edge.input.recommended ? 0x93c5fd : 0x7292bf)

      const speed = isHot ? 0.4 : edge.input.recommended ? 0.25 : 0.14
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
    this.nebulaMat.dispose()
    this.cloudSeaMat.dispose()
    this.deepStars?.geometry.dispose()
    ;(this.deepStars?.material as THREE.Material | undefined)?.dispose()
    this.stardustPoints?.geometry.dispose()
    ;(this.stardustPoints?.material as THREE.Material | undefined)?.dispose()
    this.glowTex.dispose()
    this.haloTex.dispose()
    this.flareTex.dispose()
    this.cloudTex.dispose()
    this.beaconTex.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement)
    }
  }
}
