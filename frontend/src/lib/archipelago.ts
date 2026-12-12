import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Island, District } from './island-plan'
import { atmosphere } from './atmosphere'
import { folioTree } from './grove'
import { Parts } from '../asset-lab/parts'

import climates from '../asset-lab/models/climates.json'
import valley from '../asset-lab/models/valley.json'
import fjord from '../asset-lab/models/atlas-fjord.glb?url'
import mesa from '../asset-lab/models/atlas-mesa.glb?url'
import grove from '../asset-lab/models/atlas-grove.glb?url'
import whale from '../asset-lab/models/atlas-L01.glb?url'
import book from '../asset-lab/models/atlas-L02.glb?url'

export function anchorsOf({ climate }: Island) {
  return climate === 'grove' ? valley.anchors : climates[climate]
}

export function landing(d: District, total: number) {
  const { island, region, index } = d
  const slot = region ?? island.slots[index]
  const [x, y, z] = anchorsOf(island)[slot]
  const p = new T.Vector3(x, y, z)
  if (region !== undefined && total > 1) {
    const a = (Math.PI * 2 * index) / total + (total === 2 ? 0 : 0.55)
    p.x += Math.cos(a) * 0.81
    p.z += Math.sin(a) * 0.81
  }
  return { slot, p }
}

export function islandPosition(i: number, n: number, narrow: boolean) {
  // Stagger the shores along a bent channel; compensate for the shared camera bearing.
  if (!narrow && n === 4) {
    const [x, z] = [
      [-8.7, -1.4],
      [5.7, -0.3],
      [-5.4, 13.2],
      [9.1, 14.9],
    ][i]
    return new T.Vector3(x, 0, z).applyAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(15, 85))
  }
  const cols = narrow ? (n <= 2 ? 1 : 2) : n <= 4 ? 2 : n <= 6 ? 3 : 4
  const row = Math.floor(i / cols),
    col = i % cols
  const count = Math.min(cols, n - row * cols)
  const x = (col - (count - 1) / 2) * (narrow ? 10.6 : 12.5) + (row % 2 ? 1 : -1) * (narrow ? 0.38 : 1.06)
  const z = row * (narrow ? 17.5 : 15.4) + Math.sin(i * 2.6 + 0.48) * 1.49 + (i % 2 ? 1.28 : -1.28)
  return new T.Vector3(x, 0, z).applyAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(15, 85))
}
export const overviewScale = 0.321
const models = { fjord, mesa, grove, L01: whale, L02: book }
export async function overviewIsland(island: Island, clock: { value: number }, weather: boolean) {
  const { scene } = await new GLTFLoader().loadAsync(models[island.landmark ?? island.climate])
  scene.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.unique = true
  })
  if (island.climate === 'grove' && !island.landmark) scene.add(folioTree())
  const p = new Parts()
  for (const i of island.slots) {
    const [x, y, z] = anchorsOf(island)[i]
    const hue =
      i === 0 && island.climate === 'mesa' ? '#ff4063' : ['#ffc14c', '#29e1af', '#9058ff', '#32b8fd'][i]
    p.rock(
      [x, y + 0.1, z],
      [0.89, 0.34, 0.73],
      island.climate === 'fjord' ? '#6ba6c2' : island.climate === 'mesa' ? '#bd622f' : '#416950',
    )
    p.add(new T.OctahedronGeometry(), hue, [x, y + 0.97, z], undefined, [0.62, 1.17, 0.68])
    for (const sign of [-1, 1])
      p.add(
        new T.OctahedronGeometry(),
        hue,
        [x + sign * 0.57, y + 0.57, z + 0.17],
        undefined,
        [0.28, 0.69, 0.29],
      )
  }
  const gems = p.finish()
  gems.userData.unique = true
  scene.add(gems)
  if (weather) scene.add(atmosphere(island.climate, clock, true))
  scene.scale.setScalar(overviewScale)
  return scene
}
