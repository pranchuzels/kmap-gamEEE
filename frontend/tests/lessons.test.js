import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeGroup, groupExpression } from '../src/grouping.js'
import { checkLesson, lessons } from '../src/lessons.js'
import { expressionGroups } from '../src/submittedGroups.js'

function selections(lesson, groups) {
  return groups.map((cells, termIndex) => {
    const group = analyzeGroup(lesson.board, cells)
    return lesson.board.reverse ? { ...group, termIndex } : group
  })
}

test('each example teaches a legal minimum expression and accepts reversed group order', () => {
  const expressions = ["B'", 'B', "B'C", "B'D'", "C'", "C' + B", "A'B + BC", "(A'+C) (A+C')", "B'D'", "CE' + BDE'"]
  assert.equal(lessons.length, expressions.length)
  lessons.forEach((lesson, index) => {
    const groups = selections(lesson, lesson.solution)
    assert.ok(groups.every(group => group.valid && !group.expansion), lesson.title)
    assert.equal(groupExpression(lesson.board, groups), expressions[index])
    assert.equal(checkLesson(lesson, groups.reverse()).correct, true)
    assert.equal(checkLesson(lesson, []).correct, false)
  })
})

test('reverse follows overlap and precedes POS', () => {
  assert.equal(lessons[5].title, 'Overlap essential groups')
  assert.equal(lessons[6].board.reverse, true)
  assert.equal(lessons[7].board.q_form, 'max')
})

test('the reverse example draws exactly the prompt terms including the shared cell', () => {
  const lesson = lessons[6]
  const { board, solution } = lesson
  const prompt = expressionGroups(board.q_num_var, board.q_form, board.expression)
  assert.deepEqual(prompt.map(t => t.cells), solution)
  assert.equal(groupExpression(board, selections(lesson, solution)), board.expression)
  assert.deepEqual(board.q_terms, [1, 5, 7])
  const drawings = [{ termIndex: 1, cells: [7, 5] }, { termIndex: 0, cells: [5, 1] }]
  assert.equal(checkLesson(lesson, drawings).correct, true)
})

test('reverse feedback checks term assignments and each pair independently of total coverage', () => {
  const lesson = lessons[6]
  const left = { termIndex: 0, cells: [1, 5] }
  const bottom = { termIndex: 1, cells: [5, 7] }
  for (const [groups, expected] of [
    [[left], /Select BC/],
    [[{ cells: left.cells }, bottom], /Select a term/],
    [[left, { ...bottom, termIndex: 0 }], /one group for A'B/],
    [[{ ...left, termIndex: 1 }, { ...bottom, termIndex: 0 }], /BC matches A'B/],
    [[{ ...left, cells: [1] }, bottom], /both values of C/],
    [[left, { ...bottom, cells: [7] }], /both values of A/],
    [[{ ...left, cells: [1, 3] }, bottom], /cell 3.*A = 0 and B = 1/],
    [[{ ...left, cells: [1, 5, 5] }, bottom], /once/],
  ]) {
    const verdict = checkLesson(lesson, groups)
    assert.equal(verdict.correct, false)
    assert.match(verdict.message, expected)
  }
})

test('six variables use both layer bits, then retain B for the overlapping group', () => {
  const lesson = lessons[9]
  assert.equal(lesson.board.q_num_var, 6)
  const [all, lower] = selections(lesson, lesson.solution)
  const layers = group => [...new Set(group.cells.map(i => Math.floor(i / 16)))]
  assert.deepEqual(layers(all), [0, 1, 2, 3])
  assert.deepEqual(layers(lower), [2, 3])
  assert.deepEqual(all.fixed, { C: 1, E: 0 })
  assert.deepEqual(lower.fixed, { B: 1, D: 1, E: 0 })
  assert.deepEqual(all.cells.filter(id => lower.cells.includes(id)), [35, 39, 51, 55])
  assert.equal(checkLesson(lesson, [all]).correct, false)
  // Splitting the first group by B still covers the board but costs an extra term.
  const split = selections(lesson, [all.cells.slice(0, 8), all.cells.slice(8), lower.cells])
  const verdict = checkLesson(lesson, split)
  assert.equal(verdict.correct, false)
  assert.match(verdict.message, /can grow/)
})

test('different use of X cells is accepted when both costs match', () => {
  const lesson = lessons[4]
  const alternate = selections(lesson, [[0, 1, 4, 5]])
  assert.equal(groupExpression(lesson.board, alternate), "A'")
  assert.equal(checkLesson(lesson, alternate).correct, true)
  const pair = checkLesson(lesson, selections(lesson, [[0, 1]]))
  assert.equal(pair.correct, false)
  assert.match(pair.message, /can grow/)
})

test('feedback identifies missing coverage, redundant groups and forbidden cells', () => {
  const lesson = lessons[5]
  const top = [0, 1, 2, 3]
  const middle = [1, 3, 5, 7]
  const incomplete = checkLesson(lesson, selections(lesson, [top]))
  assert.equal(incomplete.correct, false)
  assert.match(incomplete.message, /2 cells.*cell 5/)
  const extra = checkLesson(lesson, selections(lesson, [top, middle, [1, 3]]))
  assert.equal(extra.correct, false)
  assert.match(extra.message, /Remove group 3/)
  const forbidden = checkLesson(lesson, [{ cells: top }, { cells: [4, 5, 6, 7] }])
  assert.equal(forbidden.correct, false)
  assert.match(forbidden.message, /Cell 4 is a 0/)
})
