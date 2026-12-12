import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { freeInstance } from '../asset-lab/studio'
import type { Atlas3DSiteInput } from './atlas-3d-scene'
import whale from '../asset-lab/models/L01.glb?url'
import calf from '../asset-lab/models/L01-far.glb?url'
import book from '../asset-lab/models/L02.glb?url'
import pocket from '../asset-lab/models/L02-far.glb?url'

const studies = { L01: [whale, calf], L02: [book, pocket] }
export type Study = keyof typeof studies

// The two studies are preview-only. Only a local asset ID can select a model.
export function stageLandmark(
  id: Study,
  parent: T.Group,
  sites: Atlas3DSiteInput[],
  gained: boolean,
  refresh: () => void,
) {
  const explored = sites.filter((s) => s.status === 'explored' || s.status === 'complete').length
  const mastered = sites.filter((s) => s.status === 'complete').length
  const time = { value: 0 }
  let batch: T.Group | undefined, update: ((t: number, still: boolean) => void) | undefined
  let disposed = false,
    pending = false,
    failed = false,
    far: boolean | undefined
  let started: number | undefined
  function animate(model: T.Group) {
    const part = (name: string) => {
      const obj = model.getObjectByName(name)
      if (!(obj instanceof T.Mesh)) throw new Error('Missing landmark part ' + name)
      return obj
    }
    model.position.set(0.39, 1.09, -1.48)
    if (id === 'L01') {
      model.rotation.y = 0.18
      const body = part('Whale'),
        stars = part('Starlight'),
        near = part('FinNear'),
        away = part('FinFar')
      const starCount = stars.geometry.index?.count ?? stars.geometry.attributes.position.count
      stars.geometry.setDrawRange(0, Math.floor(starCount / 4) * explored)
      stars.visible = explored > 0
      stars.material = stars.material.clone()
      stars.material.emissive.setHex(0xffbc48)
      stars.material.emissiveIntensity = 0.25 + explored * 0.26
      const drops = part('Droplets')
      drops.frustumCulled = false
      drops.material = drops.material.clone()
      drops.material.emissive.setHex(0x32acdf)
      drops.material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => {
        shader.uniforms.tick = time
        shader.vertexShader =
          'uniform float tick;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
          #include <begin_vertex>
          float drop=floor(position.y+.5);
          transformed.y=.18+1.29*fract(drop*.618+tick*.55)+(position.y-drop);
          transformed.x+=.083*sin(4.*transformed.y+tick);
        `,
          )
      }
      return (t: number, still: boolean) => {
        const breath = still ? 0 : Math.sin(1.32 * t)
        const spread = still
          ? 0
          : Math.sin(Math.PI * Math.min(1, (t - (started ?? t)) / 2.2)) * (gained ? 0.57 : 0)
        body.position.y = breath * 0.104
        stars.position.copy(body.position)
        for (const [i, fin] of [near, away].entries()) {
          const s = i ? -1 : 1
          fin.position.set(-0.48, body.position.y + 2.38, 0.09 + s * 1.09)
          fin.rotation.x = s * (0.22 + 0.18 * breath - spread)
        }
      }
    }
    model.rotation.y = -0.16
    const birds = part('Flight'),
      peaks = part('Peaks')
    const sheets = [part('PageLeft'), part('PageRight')]
    // Add one gilded leaf per mastered clearing, sharing the page buffers.
    const leaves = Array.from({ length: mastered }, (_, i) => {
      const leaf = sheets[i % 2].clone()
      leaf.userData.unique = false
      model.add(leaf)
      return leaf
    })
    return (t: number, still: boolean) => {
      const phase = still ? 0 : Math.sin(1.27 * t)
      const open = still ? 1 : Math.min(1, (t - (started ?? t)) / 1.8)
      birds.position.y = phase * 0.16
      birds.rotation.y = phase * 0.054
      const lift = 0.84 + (0.16 * mastered) / sites.length - (gained ? 0.21 * (1 - open) : 0)
      peaks.scale.y = lift
      peaks.position.y = 0.91 * (1 - lift)
      sheets.forEach((sheet, i) => {
        sheet.position.y = 0.56 - i * 0.021
        sheet.rotation.z = (i ? 1 : -1) * (0.218 + mastered * 0.031 + 0.088 * (i ? phase : -phase))
      })
      leaves.forEach((leaf, i) => {
        leaf.position.y = 0.44 + i * 0.017
        leaf.rotation.z =
          (i % 2 ? 1 : -1) * (0.179 + 0.024 * i + (gained && i === mastered - 1 ? 0.45 * (1 - open) : 0))
      })
    }
  }
  async function load(low: boolean) {
    pending = true
    let model: T.Group | undefined
    try {
      model = (await new GLTFLoader().loadAsync(studies[id][Number(low)])).scene
      model.traverse((o) => {
        if (o instanceof T.Mesh) o.userData.unique = true
      })
      if (disposed) {
        freeInstance(model)
        return
      }
      const next = animate(model)
      if (batch) {
        parent.remove(batch)
        freeInstance(batch)
      }
      parent.add(model)
      batch = model
      update = next
      far = low
    } catch (error) {
      if (model) freeInstance(model)
      failed = true
      console.warn('Landmark preview unavailable', id, error)
    } finally {
      pending = false
      if (!disposed) refresh()
    }
  }
  return {
    frame(pixelWidth: number, t: number, still: boolean) {
      if (!pending && !failed && (far === undefined || (far ? pixelWidth > 165 : pixelWidth < 132)))
        void load(pixelWidth < 150)
      if (update) {
        if (!still) started ??= t
        time.value = t
        update(t, still)
      }
      return failed ? 'failed' : pending ? 'loading' : far ? 'far' : 'near'
    },
    dispose() {
      disposed = true
    },
  }
}
