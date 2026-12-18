import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeGroup, groupExpression } from '../src/grouping.js'
import { checkLesson, lessons } from '../src/lessons.js'

function selections(lesson, groups) {
  return groups.map(cells => analyzeGroup(lesson.board, cells))
}

test('each example teaches a legal minimum expression and accepts reversed group order', () => {
  const expressions = ["B'", 'B', "B'C", "B'D'", "C'", "C' + B", "(A'+C) (A+C')", "B'D'"]
  assert.equal(lessons.length, expressions.length)
  lessons.forEach((lesson, index) => {
    const groups = selections(lesson, lesson.solution)
    assert.ok(groups.every(group => group.valid && !group.expansion), lesson.title)
    assert.equal(groupExpression(lesson.board, groups), expressions[index])
    assert.equal(checkLesson(lesson, groups.reverse()).correct, true)
    assert.equal(checkLesson(lesson, []).correct, false)
  })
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
