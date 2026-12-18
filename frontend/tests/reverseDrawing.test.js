import assert from 'node:assert/strict'
import test from 'node:test'
import { groupColor } from '../src/grouping.js'
import { nextHint } from '../src/hints.js'
import { drawingPlan, reverseSubmission } from '../src/reverseDrawing.js'

const board = {
  q_num_var: 3, q_form: 'min', expression: "A + B' + C",
  reverse: true, q_terms: [], q_dont_cares: [7],
}
const last = { termIndex: 2, cells: [4, 5, 6, 7] }
const first = { termIndex: 0, cells: [2, 3, 6, 7] }
const middle = { termIndex: 1, cells: [0, 2, 4, 6] }

test('the prompt labels have no answer cells and are ordered independently of the drawings', () => {
  const plan = drawingPlan(board, [], 2, null)
  assert.deepEqual(plan.terms.map(t => t.term), ['A', "B'", 'C'])
  assert.ok(plan.terms.every(t => !('cells' in t)))
  assert.equal(plan.selected.term, 'C')
  assert.equal(drawingPlan(board, [], null, null).selected.term, 'A')
  assert.equal(drawingPlan({ ...board, reverse: false }, [], null, null), null)
  assert.equal(drawingPlan({ reverse: true, game_over: true }, [], null, null), null)
})

test('a saved term retains its color when another is removed or edited', () => {
  const before = drawingPlan(board, [last, first], null, null)
  assert.equal(before.selected.term, "B'")
  assert.deepEqual(before.terms.map(t => t.groupIndex), [1, -1, 0])
  const edited = drawingPlan(board, [last, first], 1, 1)
  assert.equal(edited.selected.term, 'A')
  const after = drawingPlan(board, [first], 2, null)
  assert.equal(after.selected.term, 'C')
  assert.equal(after.terms[0].groupIndex, 0)
  assert.equal(groupColor(after.terms[0].termIndex), groupColor(edited.selected.termIndex))
  assert.notEqual(groupColor(after.selected.termIndex), groupColor(edited.selected.termIndex))
})

test('submission preserves term assignments when drawn out of order', () => {
  const groups = [last, first, middle]
  assert.equal(drawingPlan(board, groups, null, null).selected, undefined)
  assert.deepEqual(reverseSubmission(groups), {
    groups: [last.cells, first.cells, middle.cells], term_indices: [2, 0, 1],
  })
})

test('a POS hint starts with the selected term, then moves to the next unmatched term', () => {
  const pos = { ...board, q_form: 'max', expression: "(A+B') (A+C) (B'+C)", q_dont_cares: [] }
  const plan = drawingPlan(pos, [], 2, null)
  assert.equal(plan.selected.term, "(B'+C)")
  let hint = nextHint(pos, [], '', null, plan.selected.termIndex)
  for (let step = 1; step <= 4; step++) {
    assert.equal(hint.step, step)
    assert.equal(hint.group.termIndex, 2)
    assert.deepEqual(hint.group.cells, [1, 3])
    hint = nextHint(pos, [], '', hint, plan.selected.termIndex)
  }
  assert.equal(hint.group.termIndex, 0)
  assert.equal(hint.step, 1)
})

test('swapping assignments cannot make hints report a solved expression', () => {
  const swapped = [{ ...first, termIndex: 2 }, middle, { ...last, termIndex: 0 }]
  assert.equal(nextHint(board, swapped, '').group.termIndex, 0)
  assert.equal(nextHint(board, [first, middle, last], '').step, 0)
})
