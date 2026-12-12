import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { island } from './terrain'
import { building, crystal } from './landmarks'
import type { Mode, Recipe } from './recipe'

export function assemble(recipe: Recipe, mode: Mode) {
  const object = new T.Group()
  if (mode === 'crystal') object.add(crystal())
  else {
    const terrain = mode === 'landmark' ? null : island(recipe.shape)
    if (terrain) object.add(terrain.surface)
    if (mode !== 'shape') {
      const house = building(recipe.landmark)
      if (terrain) house.position.set(...terrain.anchor)
      object.add(house)
    }
  }
  return object
}

function release(root: T.Group) {
  root.traverse((child) => {
    if (child instanceof T.Mesh) {
      child.geometry.dispose()
      for (const material of [child.material].flat()) material.dispose()
    }
  })
}

// Local-only asset catalogue. A course or model response can never provide a URL.
const files = import.meta.glob<string>('./models/*.glb', { query: '?url', import: 'default', eager: true })
const anchors = { A01: [-1.33, 0, -1.04], A02: [-1.98, 0, -0.17], A03: [-1.94, 0, -0.35] } as const

function catalogue() {
  const loader = new GLTFLoader()
  const cache = new Map<string, Promise<T.Group>>()
  function load(key: string) {
    const hit = cache.get(key)
    if (hit) return hit
    const url = files['./models/' + key + '.glb']
    if (!url) throw new Error('Missing sculpture: ' + key)
    const pending = loader
      .loadAsync(url)
      .then(({ scene }) => {
        scene.traverse((o) => {
          if (!(o instanceof T.Mesh)) return
          o.castShadow = o.receiveShadow = true
          const material = o.material
          material.side = T.DoubleSide
          material.shadowSide = T.DoubleSide
          if (material.name === 'Jewel' || material.name === 'Glass') {
            material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
              float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
              outgoingLight+=diffuseColor.rgb*.32+vec3(.13,.42,.43)*rim;
              #include <opaque_fragment>
            `,
              )
            }
          }
        })
        return scene
      })
      .catch((error) => {
        cache.delete(key)
        throw error
      })
    cache.set(key, pending)
    return pending
  }
  return {
    async compose(recipe: Recipe, mode: Mode) {
      const ids =
        mode === 'crystal'
          ? ['K01']
          : mode === 'landmark'
            ? [recipe.landmark]
            : mode === 'shape'
              ? [recipe.shape]
              : [recipe.shape, recipe.landmark]
      const objects = await Promise.all(ids.map(load))
      const group = new T.Group()
      for (const obj of objects) group.add(obj.clone())
      if (mode === 'world') group.children[1].position.fromArray(anchors[recipe.shape])
      return group
    },
    dispose() {
      for (const asset of cache.values()) void asset.then(release, () => {})
      cache.clear()
    },
  }
}

export function startStudio(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(2, Math.max(window.devicePixelRatio, 1.25)))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', '可旋转的三维模型')
  canvas.style.cssText = 'display:block;width:100%;height:100%;cursor:grab'
  host.appendChild(canvas)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-6, 6, 6, -6, 0.1, 100)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minZoom = 0.55
  controls.maxZoom = 4
  controls.minPolarAngle = 0.025
  controls.maxPolarAngle = Math.PI - 0.025
  const sun = new T.DirectionalLight('#fff0cc', 2.24)
  sun.position.set(-5, 9, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, bottom: -6, top: 6, near: 0.1, far: 24 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.015
  sun.shadow.bias = -0.00018
  const rim = new T.DirectionalLight('#9bdfff', 1.68)
  rim.position.set(2, 4, -6)
  scene.add(sun, rim, new T.HemisphereLight('#fff9f1', '#b1c3ea', 1.57))
  const fill = new T.DirectionalLight('#b5d8ff', 1.3)
  fill.position.set(-3, -6, 4)
  scene.add(fill)
  const assets = catalogue()
  let detail = false
  let revision = 0
  let current = new T.Group()
  let mode: Mode = 'world'
  let rotor: T.Object3D | undefined
  let frame = 0
  let last = 0
  let spinning = false

  const render = () => renderer.render(scene, camera)
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    const aspect = w / h
    const [width, height] = mode === 'world' ? [10.8, 10.25] : mode === 'shape' ? [10.8, 9.6] : [5.9, 6.45]
    const view = Math.max(height, width / aspect) / 2
    Object.assign(camera, { left: -view * aspect, right: view * aspect, top: view, bottom: -view })
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    render()
  }
  function reset() {
    if (rotor) rotor.rotation.z = 0.56

    camera.zoom = 1
    const y = mode === 'world' ? 0.04 : mode === 'shape' ? -1.14 : 2.12
    controls.target.set(0, y, 0)
    camera.position.set(
      mode === 'crystal' ? 2 : 5,
      y + (mode === 'world' ? 8.45 : mode === 'shape' ? 13 : 4),
      16,
    )
    camera.updateProjectionMatrix()
    controls.update()
    render()
  }
  function turn(rad: number) {
    const arm = camera.position.clone().sub(controls.target)
    arm.applyAxisAngle(new T.Vector3(0, 1, 0), rad)
    camera.position.copy(controls.target).add(arm)
    controls.update()
  }
  function tick(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (spinning && !document.hidden) {
      if (rotor) rotor.rotation.z -= dt * 0.58
      turn(dt * 0.32)
    }
    if (spinning) frame = requestAnimationFrame(tick)
  }
  function spin(value: boolean) {
    cancelAnimationFrame(frame)
    spinning = value
    if (value) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  controls.addEventListener('change', render)
  canvas.addEventListener('webglcontextrestored', render)
  return {
    reset,
    underside() {
      const y = mode === 'shape' || mode === 'world' ? -1.03 : 1.6
      controls.target.set(0, y, 0)
      camera.position.set(4, y - 12, 16)
      camera.zoom = 1
      camera.updateProjectionMatrix()
      controls.update()
      render()
    },
    spin,
    turn,
    zoom(factor: number) {
      camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom)
      camera.updateProjectionMatrix()
      render()
    },
    async show(recipe: Recipe, next: Mode, sculpted: boolean) {
      const token = ++revision
      const model = sculpted ? await assets.compose(recipe, next) : assemble(recipe, next)
      if (token !== revision) return
      const resetView = mode !== next || !current.parent
      scene.remove(current)
      if (!detail) release(current)
      detail = sculpted
      current = model
      rotor = model.getObjectByName('mill-sails')
      scene.add(current)
      mode = next
      if (rotor) rotor.rotation.z = 0.56
      if (resetView) reset()
      resize()
    },
    dispose() {
      spin(false)
      observer.disconnect()
      canvas.removeEventListener('webglcontextrestored', render)
      controls.removeEventListener('change', render)
      controls.dispose()
      revision++
      if (!detail) release(current)
      assets.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
