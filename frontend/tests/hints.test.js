import assert from 'node:assert/strict'
import test from 'node:test'
import { describeHint, nextHint, nextLessonHint } from '../src/hints.js'
import { analyzeGroup, groupingsFor } from '../src/grouping.js'
import { lessons } from '../src/lessons.js'
import { submittedGroups } from '../src/submittedGroups.js'

const map = { q_num_var: 4, q_form: 'min', q_terms: [0, 2, 8, 7], q_dont_cares: [10] }

test('all lessons walk through four hints per solution group, then clear their highlights', () => {
  for (const lesson of lessons) {
    const { board, solution, title } = lesson
    let hint = null
    for (const [index, cells] of solution.entries()) {
      const views = []
      for (let step = 1; step <= 4; step++) {
        hint = nextLessonHint(lesson, [], hint)
        assert.equal(hint.step, step, title)
        assert.deepEqual(hint.group.cells, cells, title)
        const view = describeHint(board, hint)
        assert.ok(view.message, title)
        assert.ok(view.cells.every(id => cells.includes(id)), title)
        views.push(view)
      }
      if (board.reverse) {
        assert.equal(hint.group.termIndex, index)
        assert.deepEqual(views.map(v => v.cells.length), [0, 0, 1, cells.length])
      } else {
        assert.deepEqual(views.map(v => v.cells.length), [1, 2, cells.length, cells.length])
        assert.ok(views[0].message.includes(lesson.clues[index].focus))
        assert.match(views[1].message, /Only [A-F] changes/)
        assert.equal(views[2].message, lesson.clues[index].shape)
        assert.ok(views.slice(0, 3).every(v => !v.term))
        assert.equal(views[3].term, analyzeGroup(board, cells).term, title)
      }
      assert.deepEqual(views[3].cells, cells)
    }
    const finished = nextLessonHint(lesson, [], hint)
    assert.equal(finished.step, 0, title)
    assert.deepEqual(describeHint(board, finished).cells, [])
  }
})

test('lesson hints skip completed groups and stay anchored during an edit', () => {
  const overlap = lessons[5]
  const [row, square] = overlap.solution.map(cells => ({ cells }))
  const focus = nextLessonHint(overlap, [row])
  assert.equal(focus.cell, 5)
  assert.deepEqual(focus.group.cells, square.cells)
  assert.match(describeHint(overlap.board, focus).message, /reuse/)
  const pair = nextLessonHint(overlap, [square], focus)
  assert.equal(pair.step, 2)
  assert.equal(pair.cell, 5)
  assert.equal(nextLessonHint(overlap, [square]).cell, 0)
  assert.equal(nextLessonHint(overlap, [row, square]).step, 0)
})

test('a pair covering all 1s still gets guidance on Xs, while either minimum finishes the hints', () => {
  const xs = lessons[4]
  const pair = [{ cells: [0, 1] }]
  let hint = nextLessonHint(xs, pair)
  assert.equal(hint.step, 1)
  assert.match(describeHint(xs.board, hint).message, /X cells/)
  hint = nextLessonHint(xs, pair, hint)
  hint = nextLessonHint(xs, pair, hint)
  assert.deepEqual(describeHint(xs.board, hint).cells, [0, 1, 2, 3])
  for (const cells of [[0, 1, 2, 3], [0, 1, 4, 5]]) {
    assert.equal(nextLessonHint(xs, [{ cells }]).step, 0)
  }
})

test('reverse lesson hints respect a chosen term and then move to the other term', () => {
  const reverse = lessons[6]
  let hint = nextLessonHint(reverse, [], null, 1)
  assert.match(describeHint(reverse.board, hint).message, /Start with BC/)
  for (let i = 0; i < 4; i++) hint = nextLessonHint(reverse, [], hint, 1)
  assert.equal(hint.step, 1)
  assert.equal(hint.group.termIndex, 0)
})

test('one cell, adjacent pair, largest wraparound group with X, then the term and a new cell', () => {
  let hint = null
  const advance = () => {
    hint = nextHint(map, [], '', hint)
    return describeHint(map, hint)
  }
  for (const cells of [[0], [0, 2], [0, 2, 8, 10]]) {
    const view = advance()
    assert.deepEqual(view.cells, cells)
    assert.equal(view.term, undefined)
    assert.ok(!view.message.includes("B'D'"))
  }
  assert.equal(advance().term, "B'D'")
  assert.deepEqual(advance().cells, [7])
  assert.match(advance().message, /stands alone/)
  assert.deepEqual(advance().cells, [7])
  assert.equal(advance().term, "ABC'D")
  assert.deepEqual(advance().cells, [])
})

test('drawings and typed terms both count, but a term covering forbidden cells does not', () => {
  const drawn = [{ cells: [7] }]
  assert.equal(nextHint(map, drawn, "B'D'").step, 0)
  assert.equal(nextHint(map, [], "B'D'").cell, 7)
  assert.equal(nextHint(map, drawn, "B'").cell, 0)
  assert.equal(nextHint(map, [], 'A+').cell, 0)
  const first = nextHint(map, [], '')
  const second = nextHint(map, [{ cells: [0, 2, 8, 10] }], '', first)
  assert.equal(second.step, 2)
  assert.equal(second.cell, first.cell)
})

test('largest POS group can span all four layers and wrap both axes', () => {
  const cells = [0, 16, 32, 48].flatMap(base => [0, 2, 8, 10].map(i => base + i))
  const board = { q_num_var: 6, q_form: 'max', q_terms: cells.slice(1), q_dont_cares: [0] }
  const first = nextHint(board, [], '')
  assert.equal(first.cell, 2)
  assert.deepEqual(first.group.cells, cells)
  assert.equal(first.group.term, '(D+F)')
  assert.equal(nextHint(board, [], '(D+F)').step, 0)
})

test('a largest group wins over a smaller suggested solution group', () => {
  const board = { ...map, q_terms: [0, 1, 2, 3, 4], q_dont_cares: [] }
  board.q_groupings = groupingsFor(board, [{ cells: [0, 4] }])
  assert.deepEqual(nextHint(board, [{ cells: [4] }], '').group.cells, [0, 1, 2, 3])
})

test('a tie between largest groups follows the minimum solution shown after grading', () => {
  const board = { ...map, q_num_var: 2, q_terms: [0], q_dont_cares: [1, 2] }
  board.q_groupings = groupingsFor(board, [{ cells: [0, 2] }])
  const hint = nextHint(board, [], '')
  assert.deepEqual(hint.group.cells, [0, 2])
  assert.equal(hint.group.term, "A'")
})

test('reverse hints track exact groups even with overlap, Xs and incorrect drawings', () => {
  const board = { ...map, q_num_var: 2, reverse: true, expression: "A' + B", q_terms: [], q_dont_cares: [0] }
  const first = nextHint(board, [{ cells: [2, 3] }], '')
  assert.equal(first.cell, 2)
  assert.deepEqual(first.group.cells, [0, 2])
  const second = nextHint(board, [{ cells: [0, 2] }], '')
  assert.equal(second.cell, 3)
  assert.deepEqual(second.group.cells, [2, 3])
  assert.equal(nextHint(board, [first.group, second.group], '').step, 0)
})

function reverseSteps(board, termIndex = 0) {
  let progress = null
  return Array.from({ length: 4 }, () => {
    progress = nextHint(board, [], '', progress, termIndex)
    return describeHint(board, progress)
  })
}

test('reverse SOP hints begin with a product and leave the map blank until the coordinate step', () => {
  const board = { ...map, reverse: true, q_num_var: 3, expression: "A'B + BC", q_terms: [], q_dont_cares: [] }
  const [read, fix, locate, show] = reverseSteps(board)
  assert.match(read.message, /A'B.*product is 1.*A' equal 1/)
  assert.match(fix.message, /A=0, B=1.*C can be 0 or 1.*both cells/)
  assert.deepEqual(read.cells, [])
  assert.deepEqual(fix.cells, [])
  assert.deepEqual(locate.cells, [1])
  assert.match(locate.message, /row C=0.*column AB=01.*cell 1/)
  assert.deepEqual(show.cells, [1, 5])
  assert.match(show.message, /A'B/)
  assert.equal(show.term, undefined)
  const other = reverseSteps(board, 1)
  assert.match(other[0].message, /Start with BC/)
  assert.deepEqual(other[3].cells, [5, 7])
})

test('reverse POS hints use zero polarity and include matching Xs in the final group', () => {
  const board = { ...map, reverse: true, q_num_var: 2, q_form: 'max', expression: "(A')", q_terms: [], q_dont_cares: [1] }
  const [read, fix, locate, show] = reverseSteps(board)
  assert.match(read.message, /\(A'\).*sum is 0.*A' equal 0/)
  assert.match(fix.message, /A=1.*B can be 0 or 1/)
  assert.deepEqual(locate.cells, [3])
  assert.match(locate.message, /row B=1.*column A=1/)
  assert.deepEqual(show.cells, [1, 3])
  assert.match(show.message, /X/)
})

test('reverse hints use the displayed layer, row and column order on large maps', () => {
  for (const [size, expression, location, cell] of [
    [4, "AB'CD", /row CD=11.*column AB=10/, 14],
    [5, "AB'CDE'", /A=1.*row DE=10.*column BC=01/, 25],
    [6, "A'BCD'EF'", /B=1, A=0.*row EF=10.*column CD=10/, 42],
  ]) {
    const board = { ...map, reverse: true, q_num_var: size, expression, q_terms: [], q_dont_cares: [] }
    const [, fix, locate, show] = reverseSteps(board)
    assert.match(fix.message, /one cell/)
    assert.match(locate.message, location)
    assert.deepEqual(locate.cells, [cell])
    assert.deepEqual(show.cells, [cell])
    assert.match(show.message, /on its own/)
  }
})

test('the reverse group size doubles for every omitted variable', () => {
  const board = { ...map, reverse: true, expression: "B'D'", q_terms: [], q_dont_cares: [] }
  const [, fix, , show] = reverseSteps(board)
  assert.match(fix.message, /B=0, D=0.*A and C.*4 cells/)
  assert.deepEqual(show.cells, [0, 2, 8, 10])
})

test('alternative reverse covers remain available for the dashed submission overlay', () => {
  const groups = submittedGroups({ ...map, q_num_var: 2, q_form: 'max',
    submitted_answer: "(A+B) (A+B')", feedback: { kind: 'different_groups' } })
  assert.deepEqual(groups.map(g => g.cells), [[0], [2]])
})

function checkErrorHints(board, expectedTerms) {
  let hint = null
  for (const [index, [cells, ...fixed]] of expectedTerms.entries()) {
    hint = nextHint(board, [], '', hint)
    assert.equal(hint.step, 1)
    assert.equal(hint.group.termIndex, index)
    assert.deepEqual(describeHint(board, hint).cells, board.display_groups[index])

    hint = nextHint(board, [], '', hint)
    assert.equal(hint.step, 2)
    assert.equal(hint.group.termIndex, index)
    const view = describeHint(board, hint)
    assert.deepEqual(view.cells, cells)
    for (const value of fixed) assert.ok(view.message.includes(value), view.message)
  }
  const finished = nextHint(board, [], '', hint)
  assert.equal(finished.step, 0)
  assert.deepEqual(describeHint(board, finished).cells, [])
}

test('Error finder checks each numbered SOP pair even when two illegal outlines coincide', () => {
  checkErrorHints({
    mode: 'error', q_num_var: 4, q_form: 'min', q_terms: [3, 4, 7, 8, 9, 10, 11], q_dont_cares: [0],
    expression: "A'B'C' + CD' + ABC'", display_groups: [[1, 5], [8, 9, 10, 11], [1, 5]],
  }, [
    [[0, 4], 'A=0', 'B=0', 'C=0'],
    [[8, 9, 10, 11], 'C=1', 'D=0'],
    [[3, 7], 'A=1', 'B=1', 'C=0'],
  ])
})

test('Error finder uses zero polarity for POS and includes X cells when showing the required group', () => {
  checkErrorHints({
    mode: 'error', q_num_var: 3, q_form: 'max', q_terms: [0, 3, 7], q_dont_cares: [2],
    expression: "(A+B') (B+C)", display_groups: [[3, 7], [1, 3]],
  }, [
    [[1, 5], 'A=0', 'B=1'],
    [[0, 2], 'B=0', 'C=0'],
  ])
})
