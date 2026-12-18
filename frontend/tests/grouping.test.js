import assert from 'node:assert/strict'
import test from 'node:test'
import { cellNumber } from '../src/game.js'
import { analyzeGroup, groupExpression, groupingsFor } from '../src/grouping.js'

function map(n, terms, xs = [], form = 'min') {
  return { q_num_var: n, q_terms: terms, q_dont_cares: xs, q_form: form }
}

test('SOP and POS keep the same fixed bits and invert literal polarity', () => {
  const selected = [6, 4]
  const sop = analyzeGroup(map(3, [4, 6]), selected)
  const pos = analyzeGroup(map(3, [4, 6], [], 'max'), selected)
  assert.deepEqual(selected, [6, 4])
  assert.deepEqual(sop.cells, [4, 6])
  assert.deepEqual(sop.fixed, { B: 0, C: 1 })
  assert.deepEqual(sop.eliminated, ['A'])
  assert.deepEqual(pos.fixed, sop.fixed)
  assert.equal(sop.term, "B'C")
  assert.equal(pos.term, "(B+C')")
  assert.equal(sop.expansion, null)
})

test('selections need distinct integer cells, at least one target and no forbidden value', () => {
  const board = map(2, [0], [1, 3])
  for (const width of [1, 7, '2']) {
    assert.equal(analyzeGroup(map(width, [0]), [0]).valid, false)
  }
  for (const ids of [[], [0, 0], [-1], [4], [0.5], ['0']]) {
    assert.equal(analyzeGroup(board, ids).valid, false)
  }
  assert.match(analyzeGroup(board, [1, 3]).message, /X cells/)
  assert.match(analyzeGroup(board, [0, 2]).message, /Cell 2 is a 0/)
  assert.match(analyzeGroup({ ...board, q_form: 'max' }, [0, 2]).message, /Cell 2 is a 1/)
  assert.equal(analyzeGroup(board, [0, 1]).valid, true)
})

test('shape feedback distinguishes diagonals, incomplete groups and blocked corners', () => {
  const board = map(3, [0, 1, 2, 3, 4])
  const diagonal = analyzeGroup(board, [0, 3])
  assert.equal(diagonal.valid, false)
  assert.match(diagonal.message, /one variable/)
  assert.match(analyzeGroup(board, [0, 1, 2]).message, /power of two.*cell 3/)
  const crooked = analyzeGroup(board, [0, 1, 2, 4])
  assert.equal(crooked.valid, false)
  assert.match(crooked.message, /0 in cell 5/)
  assert.equal(analyzeGroup(map(6, [0, 48]), [0, 48]).valid, false)
})

test('expansion suggests a complete legal doubling using available X cells', () => {
  const board = map(3, [0, 1, 4, 5], [2, 3])
  const pair = analyzeGroup(board, [0, 1])
  assert.deepEqual(pair.expansion, [0, 1, 2, 3])
  assert.match(pair.message, /X.*remove A/)
  const quad = analyzeGroup(board, pair.expansion)
  assert.equal(quad.valid, true)
  assert.equal(quad.term, "C'")
  assert.equal(quad.expansion, null)
})

test('whole maps produce constants and isolated cells retain all literals', () => {
  for (const form of ['min', 'max']) {
    const board = map(2, [0], [1, 2, 3], form)
    const whole = analyzeGroup(board, [0, 1, 2, 3])
    assert.deepEqual(whole.fixed, {})
    assert.deepEqual(whole.eliminated, ['A', 'B'])
    assert.equal(groupExpression(board, [whole]), form === 'min' ? '1' : '0')
    assert.equal(groupExpression(board, []), '')
  }
  assert.equal(analyzeGroup(map(6, [37]), [37]).term, "A'BC'DE'F")
})

test('four corners on each of four layers use matching backend wrap anchors', () => {
  const layers = [0, 1, 2, 3]
  const cells = layers.flatMap(layer => [0, 2, 8, 10].map(i => layer * 16 + i))
  const board = map(6, cells)
  const group = analyzeGroup(board, cells)
  assert.equal(group.term, "D'F'")
  assert.deepEqual(group.eliminated, ['A', 'B', 'C', 'E'])
  assert.deepEqual(groupingsFor(board, [group]), layers.flatMap(layer => [
    [0, 3, 3, 0, 0, 1, 1, layer],
    [0, 3, 2, 0, 3, 1, 1, layer],
    [0, 3, 1, 3, 0, 1, 1, layer],
    [0, 3, 0, 3, 3, 1, 1, layer],
  ]))
})

test('every Boolean cube from two through six variables renders exactly its cells', () => {
  for (let n = 2; n <= 6; n++) {
    const cells = Array.from({ length: 2 ** n }, (_, i) => i)
    const cols = n === 2 ? 2 : 4
    for (const fixed of cells) {
      for (const value of cells) {
        if (value & ~fixed) continue
        const expected = cells.filter(i => (i & fixed) === value)
        const board = map(n, expected)
        const group = analyzeGroup(board, expected)
        assert.ok(group.valid, group.message)
        assert.equal(group.expansion, null)
        assert.equal(2 ** group.eliminated.length, expected.length)
        const actual = []
        for (const [, , , row, col, height, width, layer] of groupingsFor(board, [group])) {
          for (let r = row; r < row + height; r++) {
            for (let c = col; c < col + width; c++) {
              actual.push(cellNumber(layer * 16 + r * cols + c, n))
            }
          }
        }
        assert.deepEqual(actual.sort((a, b) => a - b), expected)
      }
    }
  }
})
