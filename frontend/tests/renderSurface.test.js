import assert from 'node:assert/strict'
import test from 'node:test'
import { initialView, tileColors } from '../src/mapSurface.js'
import { renderSurface } from '../src/renderSurface.js'
import { describeCell, layersFor } from '../src/visualizerCells.js'

function render(size, view, active = null) {
  let pixels
  const labels = new Map()
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(image) { pixels = image.data },
    fillText(id, x, y) { labels.set(id, [Math.round(x), Math.round(y)]) },
    beginPath() {}, arc() {}, fill() {}, stroke() {}, fillRect() {},
  }
  const canvas = { clientWidth: 240, clientHeight: 240, getContext: () => ctx }
  const hit = renderSurface(canvas, {
    size, view: { ...initialView(size), ...view }, layers: layersFor(size), active,
    neighbors: active == null ? [] : describeCell(size, active).neighbors,
  })
  function colorAtLabel(id) {
    // Sample the underlying mesh before the number badge is painted.
    const [x, y] = labels.get(id)
    const start = 4 * (y * canvas.width + x)
    return '#' + [...pixels.slice(start, start + 3)].map(n => n.toString(16).padStart(2, '0')).join('')
  }
  return { hit, colorAtLabel }
}

test('the flat map picks all 16 Gray-ordered cells and ignores empty space', () => {
  const { hit } = render(4, { unwrap: 1 })
  const ids = Array.from({ length: 16 }, (_, i) => hit((i % 4 + .5) / 4, (Math.floor(i / 4) + .5) / 4))
  assert.deepEqual(ids, [0, 1, 3, 2, 4, 5, 7, 6, 12, 13, 15, 14, 8, 9, 11, 10])
  assert.equal(hit(0, 0), null)
  assert.equal(hit(-.1, .5), null)
  assert.equal(hit(1, .5), null)
})

test('a selected flat tile retains its color under the number badge', () => {
  const { colorAtLabel } = render(4, { unwrap: 1 }, 15)
  assert.equal(colorAtLabel(15), tileColors[10])
})

test('the overhead torus has an open hole and picks the near face on both rims', () => {
  const { hit } = render(4, { yaw: 0, pitch: Math.PI / 2 })
  assert.equal(hit(.5, .5), null)
  assert.equal(hit(.33, .33), 0)
  assert.equal(hit(.23, .23), 4)
})

test('scanning down the stack picks each layer in Gray order', () => {
  for (const size of [5, 6]) {
    const { hit } = render(size, { yaw: 0, pitch: .3, spacing: 2.1 })
    const layers = new Set()
    for (let i = 0; i < 100; i++) {
      const id = hit(.6, i / 100)
      if (id != null) layers.add(Math.floor(id / 16))
    }
    assert.deepEqual([...layers], size === 5 ? [0, 1] : [0, 1, 3, 2])
  }
})
