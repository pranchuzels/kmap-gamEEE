import assert from 'node:assert/strict'
import test from 'node:test'
import { faceCell, initialView, makeSurface } from '../src/mapSurface.js'

const coordinates = Array.from({ length: 9 }, (_, i) => i / 2)

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `Expected ${expected}, got ${actual}`)
}

function vector(actual, expected) {
  assert.equal(actual.length, 3)
  expected.forEach((value, i) => near(actual[i], value))
}

function sameSeam(first, last) {
  vector(first.point, last.point)
  vector(first.normal, last.normal)
  near(first.inside, last.inside)
}

test('the torus joins both pairs of edges without a crease', () => {
  const surface = makeSurface(4, initialView(4))
  for (const t of coordinates) {
    sameSeam(surface(0, t), surface(4, t))
    sameSeam(surface(t, 0), surface(t, 4))
  }
  near(surface(2, 0).inside, 1)
  near(surface(2, 2).inside, 0)
})

test('the straight tube opens the column seam and keeps the row seam closed', () => {
  const surface = makeSurface(4, { ...initialView(4), unwrap: 0.56, yaw: 0, pitch: 0 })
  const radius = 4 / (2 * Math.PI)
  for (const u of coordinates) {
    sameSeam(surface(u, 0), surface(u, 4))
    vector(surface(u, 0).point, [u - 2, 0, -radius])
    vector(surface(u, 1).point, [u - 2, -radius, 0])
    vector(surface(u, 2).point, [u - 2, 0, radius])
    vector(surface(u, 3).point, [u - 2, radius, 0])
  }
})

test('fully unwrapped cells form a centered square facing the viewer', () => {
  const surface = makeSurface(4, { ...initialView(4), unwrap: 1 })
  for (const u of coordinates) {
    for (const v of coordinates) {
      const { point, normal, inside } = surface(u, v)
      vector(point, [u - 2, v - 2, 0])
      vector(normal, [0, 0, 1])
      near(inside, 0)
    }
  }
})

test('unwrapping keeps positions finite and normals unit length near both straightening limits', () => {
  const steps = Array.from({ length: 101 }, (_, i) => i / 100)
  for (const unwrap of [...steps, 0.558, 0.559, 0.559999, 0.560001, 0.999, 0.999999]) {
    const surface = makeSurface(4, { ...initialView(4), unwrap })
    for (const u of coordinates) {
      for (const v of coordinates) {
        const { point, normal, inside } = surface(u, v)
        assert.ok(point.every(Number.isFinite), `Invalid point at ${u}, ${v} with unwrap ${unwrap}`)
        near(Math.hypot(...normal), 1)
        assert.ok(inside >= 0 && inside <= 1)
      }
    }
  }
})

test('focusing each tile turns its visible surface toward the camera, including inner rows', () => {
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const surface = makeSurface(4, { ...initialView(4), ...faceCell(row, col) })
      const { normal } = surface(col + 0.5, row + 0.5)
      near(normal[0], 0)
      assert.ok(normal[2] > 0.9)
    }
  }
})

for (const [size, count] of [[5, 2], [6, 4]]) {
  test(`${size}-variable layers are evenly spaced, centered and rotate together`, () => {
    for (const spacing of [initialView(size).spacing, 2.75]) {
      const view = { ...initialView(size), spacing, yaw: 0, pitch: 0 }
      const stack = makeSurface(size, view)
      const overhead = makeSurface(size, { ...view, pitch: Math.PI / 2 })
      for (let index = 0; index < count; index++) {
        const offset = (index - (count - 1) / 2) * spacing
        for (const [u, v] of [[0, 0], [2, 2], [1, 3], [4, 4]]) {
          const side = stack(u, v, index)
          vector(side.point, [u - 2, offset, v - 2])
          vector(side.normal, [0, -1, 0])
          const top = overhead(u, v, index)
          vector(top.point, [u - 2, v - 2, -offset])
          vector(top.normal, [0, 0, 1])
        }
      }
    }
  })
}
