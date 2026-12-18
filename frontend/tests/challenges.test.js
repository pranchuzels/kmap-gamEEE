import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyMap, paintMap, promptGroups, studentBoard, submissionFor } from '../src/challenges.js'
import { nextHint, describeHint } from '../src/hints.js'
import {
  pendingAttack, pendingSurvival, readQuestion, readSurvival,
  rememberAttack, rememberSurvival, remainingSeconds,
} from '../src/game.js'

const puzzle = {
  mode: 'error', difficulty: 1, q_num_var: 2, q_terms: [0, 1, 2], q_form: 'min', q_dont_cares: [],
  expression: "A + B'", display_groups: [[0, 1], [0, 2]],
}
const game = {
  ...puzzle, username: 'Ada', session_id: 'run', question_id: 1, questions_solved: 0,
  lives: 3, time_limit: 60, server_time: '2026-01-01T10:00:00Z', expires_at: '2026-01-01T10:01:00Z',
}

test('Error finder preserves mismatched term and outline pairs in play and in review', () => {
  const pairs = [{ term: 'A', cells: [0, 1] }, { term: "B'", cells: [0, 2] }]
  assert.deepEqual(promptGroups(puzzle), pairs)
  assert.deepEqual(promptGroups({ ...puzzle, prompt_expression: puzzle.expression, expression: "A' + B'" }), pairs)
  assert.deepEqual(promptGroups({ ...puzzle, q_form: 'max', expression: "(A+B) (B')" })
    .map(group => group.term), ['(A+B)', "(B')"])
  assert.deepEqual(promptGroups({ mode: 'practice' }), [])
})

test('Error finder grades one or more distinct selections, independent of click order', () => {
  const picks = [1, 0]
  assert.deepEqual(submissionFor(puzzle, '', null, [0]), { error_indices: [0] })
  assert.deepEqual(submissionFor(puzzle, '', null, picks), { error_indices: [0, 1] })
  assert.deepEqual(picks, [1, 0])
  for (const pick of [null, [], [-1], [2], [1, 1], [0, null], '1']) {
    assert.equal(submissionFor(puzzle, 'A', null, pick), null)
  }
})

test('normal practice grades only the text, while reverse grades saved assignments', () => {
  const editor = { groups: [{ termIndex: 1, cells: [0, 2] }], pending: true }
  assert.equal(submissionFor({ mode: 'practice' }, ' ', editor), null)
  assert.deepEqual(submissionFor({ mode: 'practice' }, ' B ', editor), { answer: 'B' })
  assert.equal(submissionFor({ reverse: true }, 'B', editor), null)
  assert.deepEqual(submissionFor({ reverse: true }, '', { ...editor, pending: false }),
    { groups: [[0, 2]], term_indices: [1] })
})

test('Optimize it opens blank except X cells and uses only student values for groups and submission', () => {
  for (const size of [2, 3, 4, 5, 6]) {
    for (const form of ['min', 'max']) {
      const board = { ...puzzle, mode: 'optimize', q_num_var: size, q_form: form, q_dont_cares: [0], q_terms: [1] }
      const target = form === 'min' ? 1 : 0
      const last = 2 ** size - 1
      const blank = emptyMap(board)
      assert.equal(blank.filter(v => v === '').length, last)
      assert.equal(blank[0], 'x')
      assert.deepEqual(studentBoard(board, blank).q_terms, [])
      const marked = paintMap(blank, size, [0, last], target)
      assert.equal(marked[0], 'x')
      assert.deepEqual(studentBoard(board, marked).q_terms, [last])
      assert.deepEqual(paintMap(marked, size, [last], target), blank)
      assert.equal(submissionFor(studentBoard(board, marked), 'A'), null)
      const complete = studentBoard(board, marked.map(cell => cell === '' ? 1 - target : cell))
      assert.deepEqual(submissionFor(complete, ' A '), { answer: 'A', map_terms: [last] })
      assert.equal(submissionFor(complete, ' '), null)
      assert.equal(submissionFor(board, 'A'), null)
      assert.deepEqual(board.q_terms, [1])
    }
  }
})

test('Optimize it hints work from the selected term and leave the X and blank cells untouched', () => {
  const board = { ...puzzle, mode: 'optimize', reverse: true, expression: "A + B", q_dont_cares: [3] }
  const work = studentBoard(board, emptyMap(board))
  let hint
  for (let i = 1; i <= 4; i++) {
    hint = nextHint(work, [], '', hint, 1)
    assert.equal(hint.group.term, 'B')
    assert.equal(hint.step, i)
  }
  assert.deepEqual(describeHint(work, hint).cells, [2])
  assert.deepEqual(work.tutorial_cells, ['', '', '', 'x'])
})

test('Survival review has no clock and can be resumed with selected groups and a solution', () => {
  const review = {
    username: 'Ada', difficulty: 1, session_id: 'run', question_id: 1, questions_solved: 0, lives: 2,
    previous: { correct: false, question_id: 1 }, reviewing: true, game_over: false,
    last_map: { ...puzzle, q_groupings: [], submitted_error_indices: [0], error_indices: [0, 1] },
  }
  const resumed = readSurvival(review, 999999)
  assert.equal(resumed.reviewing, true)
  assert.equal(resumed.deadline, undefined)
  assert.deepEqual(resumed.last_map.submitted_error_indices, [0])
  for (const bad of [{ last_map: null }, { previous: null }, { question_id: 2 }, { lives: 0 }]) {
    assert.throws(() => readSurvival({ ...review, ...bad }))
  }
})

test('drills require both their starting expression and in-bounds outlines', () => {
  for (const mode of ['error', 'optimize']) {
    const board = { ...puzzle, mode, practice_token: 'signed' }
    assert.equal(readQuestion(board, 'practice').mode, mode)
    for (const bad of [{ expression: '' }, { display_groups: [] }, { display_groups: [[1], [4]] }]) {
      assert.throws(() => readQuestion({ ...board, ...bad }, 'practice'))
      assert.throws(() => readSurvival({ ...game, mode, ...bad }))
    }
  }
})

test('Survival resumes the same countdown and grants a fresh clock on the next question', () => {
  const first = readSurvival(game, 5000)
  assert.equal(first.deadline, 65000)
  assert.equal(first.is_survival, true)
  const resumed = readSurvival({ ...game, server_time: '2026-01-01T10:00:35Z' }, 40000)
  assert.equal(resumed.deadline, first.deadline)
  assert.equal(remainingSeconds(resumed.deadline, 66000), 0)
  const next = readSurvival({
    ...game, lives: 2, question_id: 2, mode: 'reverse', reverse: true, q_terms: [],
    server_time: '2026-01-01T10:01:01Z', expires_at: '2026-01-01T10:02:01Z',
  }, 66000)
  assert.equal(remainingSeconds(next.deadline, 66000), 60)
  const medium = readSurvival({
    ...game, difficulty: 2, time_limit: 120, questions_solved: 5, question_id: 6,
    expires_at: '2026-01-01T10:02:00Z',
  }, 90000)
  assert.equal(remainingSeconds(medium.deadline, 90000), 120)
})

test('only completed Survival runs have zero lives and even zero solves can rank', () => {
  for (const bad of [{ lives: 0 }, { lives: 4 }, { mode: 'reverse' }, { question_id: null }, { time_limit: 0 }]) {
    assert.throws(() => readSurvival({ ...game, ...bad }))
  }
  const result = { username: 'Ada', questions_solved: 0, game_over: true, lives: 0, rank: 1, leaderboard: [] }
  assert.equal(readSurvival(result).rank, 1)
  assert.throws(() => readSurvival({ ...result, lives: 2 }))
})

test('Survival and Time Attack can be resumed independently', t => {
  const store = new Map()
  globalThis.window = { sessionStorage: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  } }
  t.after(() => { delete globalThis.window })
  rememberAttack('attack')
  rememberSurvival('survival')
  assert.equal(pendingSurvival(), 'survival')
  rememberSurvival(null)
  assert.equal(pendingSurvival(), null)
  assert.equal(pendingAttack(), 'attack')
})
