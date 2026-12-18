import assert from 'node:assert/strict'
import test from 'node:test'
import { describeCell, layersFor } from '../src/visualizerCells.js'

const axes = ['00', '01', '11', '10']
const stacks = {
  4: [[0, '']],
  5: [[0, 'A = 0'], [1, 'A = 1']],
  6: [[0, 'B = 0 · A = 0'], [1, 'B = 0 · A = 1'], [3, 'B = 1 · A = 1'], [2, 'B = 1 · A = 0']],
}

for (const size of [4, 5, 6]) {
  test(`${size} variables place every cell at its Gray grid position and binary layer`, () => {
    const stack = layersFor(size)
    assert.deepEqual(stack.map(({ layer, label }) => [layer, label]), stacks[size])
    for (const { layer, cells } of stack) {
      const layerBits = size === 4 ? '' : layer.toString(2).padStart(size - 4, '0')
      assert.equal(cells.length, 16)
      for (const [row, rowBits] of axes.entries()) {
        for (const [col, colBits] of axes.entries()) {
          const id = cells[row * 4 + col]
          assert.equal(id, parseInt(layerBits + rowBits + colBits, 2))
          const info = describeCell(size, id)
          assert.deepEqual([info.row, info.col, info.layer], [row, col, layer])
          assert.deepEqual([info.rowBits, info.colBits, info.layerBits], [rowBits, colBits, layerBits])
        }
      }
    }
  })

  test(`${size} variables connect wrapped edges and matching positions in adjacent layers`, () => {
    const stack = layersFor(size)
    for (const [index, { cells }] of stack.entries()) {
      for (const [position, id] of cells.entries()) {
        const row = Math.floor(position / 4)
        const col = position % 4
        const expected = new Set()
        for (const step of [-1, 1]) {
          expected.add(cells[((row + step + 4) % 4) * 4 + col])
          expected.add(cells[row * 4 + (col + step + 4) % 4])
          if (stack.length > 1) {
            const adjacent = stack[(index + step + stack.length) % stack.length]
            expected.add(adjacent.cells[position])
          }
        }
        const { neighbors } = describeCell(size, id)
        assert.equal(neighbors.length, size)
        assert.deepEqual(new Set(neighbors), expected)
        for (const neighbor of neighbors) {
          assert.match((id ^ neighbor).toString(2), /^10*$/)
          assert.ok(describeCell(size, neighbor).neighbors.includes(id))
        }
      }
    }
  })
}

test('unsupported sizes and out-of-map IDs are rejected', () => {
  for (const size of [3, 7, 4.5, '5']) {
    assert.throws(() => layersFor(size), RangeError)
    assert.throws(() => describeCell(size, 0), RangeError)
  }
  for (const size of [4, 5, 6]) {
    for (const id of [-1, 2 ** size, 0.5, '0']) {
      assert.throws(() => describeCell(size, id), RangeError)
    }
  }
})
