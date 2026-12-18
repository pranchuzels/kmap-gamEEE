import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeGroup, groupingsFor } from '../src/grouping.js'
import { completedLessons, coverage, firstIncomplete, saveLessons, solutionGroups } from '../src/learning.js'
import { lessons } from '../src/lessons.js'

test('lesson overlays recover their original terms and group order even if pieces arrive reversed', () => {
  for (const { board, solution, title } of lessons) {
    const groups = solution.map(cells => analyzeGroup(board, cells))
    const pieces = groupingsFor(board, groups)
    assert.deepEqual(solutionGroups(board, pieces.reverse()), groups, title)
    assert.deepEqual(solutionGroups(board, []), [])
  }
})

test('corner pieces on four layers form a single group separate from an overlapping pair', () => {
  const corners = [0, 1, 2, 3].flatMap(layer => [0, 2, 8, 10].map(i => 16 * layer + i))
  const board = { q_num_var: 6, q_form: 'min', q_terms: [...corners, 49], q_dont_cares: [] }
  const groups = [corners, [48, 49]].map(cells => analyzeGroup(board, cells))
  const pieces = groupingsFor(board, groups)
  assert.equal(pieces.length, 17)
  const restored = solutionGroups(board, pieces)
  assert.deepEqual(restored, groups)
  assert.deepEqual(restored.map(group => group.term), ["D'F'", "ABC'E'F'"])
})

test('coverage counts shared targets once and ignores unused X cells', () => {
  const board = { q_num_var: 3, q_form: 'max', q_terms: [0, 1, 3, 5, 7], q_dont_cares: [2, 6] }
  const row = analyzeGroup(board, [0, 1, 2, 3])
  const square = analyzeGroup(board, [1, 3, 5, 7])
  assert.deepEqual(coverage(board, []), board.q_terms)
  assert.deepEqual(coverage(board, [row]), [5, 7])
  assert.deepEqual(coverage(board, [row, square]), [])
})

function useStorage(t, storage) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
}

test('progress survives reload and resumes the first unfinished lesson, then returns to review', t => {
  const store = new Map()
  useStorage(t, { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) })
  assert.deepEqual(completedLessons(3), new Set())
  saveLessons(new Set([2, 0]))
  const done = completedLessons(3)
  assert.deepEqual(done, new Set([0, 2]))
  assert.equal(firstIncomplete(done, 3), 1)
  done.add(1)
  saveLessons(done)
  assert.equal(firstIncomplete(completedLessons(3), 3), 0)
})

test('progress discards duplicates, invalid indices, malformed JSON and unexpected values', t => {
  let saved = '[0,0,"1",null,-1,1.5,true,2,3]'
  useStorage(t, { getItem: () => saved })
  assert.deepEqual(completedLessons(3), new Set([0, 2]))
  for (saved of ['[', '{}', 'null']) assert.deepEqual(completedLessons(3), new Set())
})

test('blocked storage leaves in-memory progress usable', t => {
  const blocked = () => { throw new Error('Storage unavailable') }
  useStorage(t, { getItem: blocked, setItem: blocked })
  const done = completedLessons(3)
  assert.equal(done.size, 0)
  done.add(0)
  assert.doesNotThrow(() => saveLessons(done))
  assert.equal(firstIncomplete(done, 3), 1)
})
