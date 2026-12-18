import assert from 'node:assert/strict'
import test from 'node:test'
import { groupingsFor } from '../src/grouping.js'
import { submittedForm, submittedGroups } from '../src/submittedGroups.js'

function board(form, answer, kind = 'wrong_values', terms = [], size = 2) {
  return {
    q_num_var: size, q_form: form, q_terms: [0], q_dont_cares: [],
    submitted_answer: answer, feedback: { kind, terms },
  }
}

test('SOP keeps the spelling, parentheses and order of each submitted product', () => {
  const map = board('min', '  ( b A ’ ) + a′  B + C ‘  ', 'wrong_values', ["BA'", "A'B", "C'"], 3)
  assert.equal(submittedForm(map), 'min')
  assert.deepEqual(submittedGroups(map), [
    { term: '( b A ’ )', cells: [1, 5], fixed: { A: 0, B: 1 }, eliminated: ['C'] },
    { term: 'a′  B', cells: [1, 5], fixed: { A: 0, B: 1 }, eliminated: ['C'] },
    { term: 'C ‘', cells: [0, 1, 2, 3], fixed: { C: 0 }, eliminated: ['A', 'B'] },
  ])
})

test('POS covers zeros and keeps bare sums, single literals and adjacent factors distinct', () => {
  const map = board('max', " (b + A') b′  (A) ", 'nonminimal', ["(B+A')", "(B')", '(A)'])
  assert.equal(submittedForm(map), 'max')
  assert.deepEqual(submittedGroups(map), [
    { term: "(b + A')", cells: [1], fixed: { A: 1, B: 0 }, eliminated: [] },
    { term: 'b′', cells: [2, 3], fixed: { B: 1 }, eliminated: ['A'] },
    { term: '(A)', cells: [0, 2], fixed: { A: 0 }, eliminated: ['B'] },
  ])
  assert.deepEqual(submittedGroups(board('max', 'a + B ′')), [
    { term: 'a + B ′', cells: [2], fixed: { A: 0, B: 1 }, eliminated: [] },
  ])
  assert.deepEqual(submittedGroups(board('max', 'a ′B')).map(g => g.term), ['a ′', 'B'])
  assert.deepEqual(submittedGroups(board('max', ' b '))[0].cells, [0, 1])
})

test('wrong-form feedback reconstructs the actual form without a server term list', () => {
  const pos = board('min', '(A+B)(a + b’)', 'wrong_form')
  const sop = board('max', "a B + (A'B)", 'wrong_form')
  assert.equal(submittedForm(pos), 'max')
  assert.equal(submittedForm(sop), 'min')
  assert.deepEqual(submittedGroups(pos).map(g => [g.term, g.cells]), [['(A+B)', [0]], ['(a + b’)', [2]]])
  assert.deepEqual(submittedGroups(sop).map(g => [g.term, g.cells]), [['a B', [3]], ["(A'B)", [2]]])
})

test('a submitted term can wrap across both axes and layers, including incorrect cells', () => {
  const map = board('min', "A + C'E'", 'wrong_values', ['A', "C'E'"], 5)
  const groups = submittedGroups(map)
  assert.deepEqual(groups[1].cells, [0, 2, 8, 10, 16, 18, 24, 26])
  const corners = groupingsFor(map, groups).filter(([id]) => id === 1)
  assert.deepEqual(corners.map(([, wrap, , row, col, , , layer]) => [wrap, row, col, layer]), [
    [3, 0, 0, 0], [3, 0, 3, 0], [3, 3, 0, 0], [3, 3, 3, 0],
    [3, 0, 0, 1], [3, 0, 3, 1], [3, 3, 0, 1], [3, 3, 3, 1],
  ])
})

test('opposite literals have no cells and repeated groups keep their original indices', () => {
  const map = board('min', "aA' + AA + a", 'nonminimal', ["AA'", 'AA', 'A'])
  const groups = submittedGroups(map)
  assert.deepEqual(groups[0], { term: "aA'", cells: [], fixed: {}, eliminated: [] })
  assert.deepEqual(groups.slice(1).map(g => [g.term, g.cells]), [['AA', [1, 3]], ['a', [1, 3]]])
  assert.deepEqual(groupingsFor(map, groups).map(([index]) => index), [1, 2])
  const pos = submittedGroups(board('max', "(a+a′)(B+B)", 'nonminimal'))
  assert.deepEqual(pos.map(g => g.cells), [[], [0, 1]])
})

test('constant submissions preserve their labels with either full or empty coverage', () => {
  for (const [form, full, empty] of [['min', '1', '0'], ['max', '0', '1']]) {
    assert.deepEqual(submittedGroups(board(form, full)), [
      { term: full, cells: [0, 1, 2, 3], fixed: {}, eliminated: ['A', 'B'] },
    ])
    assert.deepEqual(submittedGroups(board(form, empty)), [
      { term: empty, cells: [], fixed: {}, eliminated: [] },
    ])
  }
})

test('single literals follow the layer, row and column bit weights for every map size', () => {
  for (const weights of [[1, 2], [2, 1, 4], [2, 1, 8, 4], [16, 2, 1, 8, 4], [16, 32, 2, 1, 8, 4]]) {
    const cells = Array.from({ length: 2 ** weights.length }, (_, i) => i)
    weights.forEach((weight, i) => {
      const letter = 'ABCDEF'[i]
      for (const form of ['min', 'max']) {
        const [group] = submittedGroups(board(form, letter, 'wrong_values', [], weights.length))
        assert.deepEqual(group.cells, cells.filter(cell => Boolean(cell & weight) === (form === 'min')))
      }
    })
  }
})

test('missing, syntax, correct and ungraded answers do not draw attempted groups', () => {
  for (const map of [null, {}, board('min', undefined), board('min', '  '),
    board('min', '(A+', 'syntax'), board('max', 'B', 'correct'), board('min', 'A', 'other'),
    board('min', 'F'), board('max', 'A++B'), board('min', 'AA', 'wrong_values', [], 7)]) {
    assert.deepEqual(submittedGroups(map), [])
  }
})
