import test from 'node:test'
import assert from 'node:assert/strict'
import { groupingsFor } from '../src/grouping.js'
import { groupAtCell, groupPieces, neighbor, selectRectangle } from '../src/components/kmapGeometry.js'

test('taps toggle Gray-ordered terms and reversed drags add a rectangle once', () => {
  assert.deepEqual(selectRectangle([], 2, 2, 3), [3])
  assert.deepEqual(selectRectangle([1, 3], 2, 2, 3), [1])
  assert.deepEqual(selectRectangle([0, 5], 10, 5, 4), [0, 5, 7, 13, 15])
  assert.deepEqual(selectRectangle([], 3, 0, 2), [0, 1, 2, 3])
})

test('multiple edge drags build a wrapped group', () => {
  const left = selectRectangle([], 0, 4, 4)
  const both = selectRectangle(left, 3, 7, 4)
  assert.deepEqual(both, [0, 2, 4, 6])
  const pieces = groupingsFor({ q_num_var: 4 }, [{ cells: both }])
  assert.deepEqual(groupPieces(pieces, 0).map(p => p.open), ['left', 'right'])
})

test('cross-layer drags keep fixed layer bits and replicate the rectangle', () => {
  assert.deepEqual(selectRectangle([], 0, 17, 5), [0, 1, 16, 17])
  assert.deepEqual(selectRectangle([], 32, 0, 6), [0, 32])
  assert.deepEqual(selectRectangle([], 16, 49, 6), [16, 17, 48, 49])
  assert.deepEqual(selectRectangle([], 16, 32, 6), [0, 16, 32, 48])
})

test('wrap pieces open at the outer edges in each layer', () => {
  const pieces = groupingsFor({ q_num_var: 5 }, [{ cells: [0, 2, 8, 10, 16, 18, 24, 26] }])
  for (const layer of [0, 1]) {
    assert.deepEqual(groupPieces(pieces, layer).map(p => p.open),
      ['left top', 'right top', 'left bottom', 'right bottom'])
  }
})

test('all fragments of a group share a single keyboard stop across edges and layers', () => {
  const groupings = groupingsFor({ q_num_var: 5 }, [
    { cells: [0, 2, 8, 10, 16, 18, 24, 26] }, { cells: [24, 25] },
  ])
  const pieces = [0, 1].flatMap(layer => groupPieces(groupings, layer))
  assert.deepEqual(pieces.filter(piece => piece.first).map(piece => piece.group), [0, 1])
  assert.equal(pieces.filter(piece => piece.group === 0).length, 8)
})

test('the topmost group at a shared cell cycles through all the overlapping terms', () => {
  const groupings = groupingsFor({ q_num_var: 4 }, [
    { cells: [0, 1, 2, 3] }, { cells: [0, 4] }, { cells: [0, 2, 8, 10] },
  ])
  const atOrigin = pinned => groupAtCell(groupPieces(groupings, 0, pinned)
    .filter(p => p.row === 0 && p.col === 0))
  assert.equal(groupAtCell([]), undefined)
  assert.equal(groupAtCell(groupPieces(groupings.slice(0, 1), 0, 0)), 0)
  assert.equal(atOrigin(null), 2)
  assert.equal(atOrigin(2), 1)
  assert.equal(atOrigin(1), 0)
  assert.equal(atOrigin(0), 2)
})

test('coincident borders are offset while independent groups share a lane', () => {
  const pieces = groupingsFor({ q_num_var: 4 }, [
    { cells: [0, 1] }, { cells: [0, 4] }, { cells: [8, 9] },
  ])
  assert.deepEqual(groupPieces(pieces, 0).map(p => p.lane), [0, 1, 0])
})

test('keyboard arrows wrap within their axis and layer', () => {
  assert.equal(neighbor(0, 'ArrowUp', 2), 2)
  assert.equal(neighbor(3, 'ArrowRight', 3), 0)
  assert.equal(neighbor(16, 'ArrowLeft', 5), 19)
  assert.equal(neighbor(63, 'ArrowDown', 6), 51)
  assert.equal(neighbor(31, 'Home', 6), 28)
  assert.equal(neighbor(20, 'End', 5), 23)
  assert.equal(neighbor(1, 'Enter', 3), null)
})
