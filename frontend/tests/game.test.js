import assert from 'node:assert/strict'
import test from 'node:test'
import { dailyAttempt } from '../src/daily.js'
import { solutionGroups } from '../src/learning.js'
import {
  cellNumber, elapsedSeconds, pendingAttack, readAttack, readQuestion, rememberAttack,
  remainingSeconds, tutorialMap, tutorialTerms,
} from '../src/game.js'

const question = {
  username: 'Ada', difficulty: 1, q_num_var: 2, q_form: 'min',
  q_terms: [1], q_dont_cares: [], q_groupings: [],
}

test('all map sizes preserve Gray order and cover each term exactly once', () => {
  const four = [0, 1, 3, 2, 4, 5, 7, 6, 12, 13, 15, 14, 8, 9, 11, 10]
  for (const size of [2, 3, 4, 5, 6]) {
    const indexes = Array.from({ length: 2 ** size }, (_, i) => i)
    const expected = size === 2 ? indexes : indexes.map(i => four[i % 16] + i - i % 16)
    assert.deepEqual(indexes.map(i => cellNumber(i, size)), expected)
    assert.equal(new Set(expected).size, 2 ** size)
  }
})

test('SOP, POS and X cells use the same layer and axis order', () => {
  const { tutorial_cells: cells } = tutorialMap(6)
  cells[2] = 1
  cells[58] = 1
  cells[31] = 'x'
  assert.deepEqual(tutorialTerms(cells, 'min', 6), { terms: [3, 63], dont_cares: [26] })
  const pos = tutorialTerms(cells, 'max', 6)
  assert.deepEqual(pos.dont_cares, [26])
  assert.equal(pos.terms.length, 61)
  for (const term of [3, 63, 26]) assert.ok(!pos.terms.includes(term))
})

test('practice accepts the signed next question with X cells disabled', () => {
  const next = { ...question, score: 1, practice_token: 'signed', allow_dont_cares: false }
  assert.deepEqual(readQuestion(next, 'practice'), next)
  assert.throws(() => readQuestion(question, 'practice'))
  assert.throws(() => readQuestion({ ...next, q_terms: null }, 'practice'))
})

test('reverse questions require a prompt and accept a blank map', () => {
  const reverse = { ...question, reverse: true, expression: "A'B", q_terms: [], practice_token: 'signed' }
  assert.deepEqual(readQuestion(reverse, 'practice'), reverse)
  assert.throws(() => readQuestion({ ...reverse, expression: ' ' }, 'practice'), /Incomplete map/)
})

test('only practice can start without a username', () => {
  const anonymous = { ...question, practice_token: 'signed' }
  delete anonymous.username
  assert.deepEqual(readQuestion(anonymous, 'practice'), anonymous)
  assert.throws(() => readQuestion({ ...anonymous, practice_token: null }, 'practice'), /Missing practice/)
  for (const mode of ['timed', 'time-attack']) {
    assert.throws(() => readQuestion(anonymous, mode), /Incomplete map/)
  }
})

test('daily elapsed time resumes with a skewed device clock and a delayed tick', () => {
  const daily = readQuestion({
    ...question, difficulty: 4, session_id: 'daily',
    time_started: '2026-01-01T00:00:00Z', server_time: '2026-01-01T00:00:30.500Z',
  }, 'timed', 100000)
  assert.equal(elapsedSeconds(daily.startedAt, 100000), 30)
  assert.equal(elapsedSeconds(daily.startedAt, 115500), 46)
  assert.equal(elapsedSeconds(daily.startedAt, 0), 0)
})

test('Time Attack follows the server deadline even when a stale answer resyncs the question', () => {
  const active = {
    ...question, session_id: 'attack', question_id: 2, questions_solved: 1,
    server_time: '2026-01-01T00:00:30.500Z', expires_at: '2026-01-01T00:01:00Z',
    game_over: false,
  }
  const current = readQuestion(active, 'time-attack', 3000)
  assert.equal(current.is_time_attack, true)
  assert.equal(current.questions_solved, 1)
  assert.equal(remainingSeconds(current.deadline, 3000), 30)
  assert.equal(remainingSeconds(current.deadline, 32499), 1)
  assert.equal(remainingSeconds(current.deadline, 32500), 0)
  assert.equal(remainingSeconds(current.deadline, 70000), 0)
  const delayed = readAttack({ ...active, question_id: 3, questions_solved: 2 }, current)
  assert.equal(delayed.deadline, current.deadline)
  assert.throws(() => readQuestion({ ...active, expires_at: null }, 'time-attack'))
  assert.throws(() => readQuestion({ ...active, question_id: null }, 'time-attack'))
})

test('a lost daily start is retried with the original ID and keeps any previous session', t => {
  const store = new Map()
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  } }
  t.after(() => { delete globalThis.window })

  const player = dailyAttempt('Ada Example')
  const first = player.start()
  assert.match(first.start_id, /^[0-9a-f-]{36}$/)
  assert.deepEqual(dailyAttempt('  ADA  example ').start(), first)
  assert.notEqual(dailyAttempt('Other').start().start_id, first.start_id)
  player.remember('yesterday')
  const next = player.start()
  assert.notEqual(next.start_id, first.start_id)
  assert.equal(next.session_id, 'yesterday')
  assert.deepEqual(player.start(), next)
  player.remember('today')
  player.finish('yesterday')
  assert.equal(player.start().session_id, 'today')
  player.finish('today')
  assert.equal(player.start().session_id, undefined)
})

test('only a Time Attack session ID survives reload and the server supplies the result', t => {
  const store = new Map()
  globalThis.window = { sessionStorage: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  } }
  t.after(() => { delete globalThis.window })
  rememberAttack('private-run')
  assert.equal(pendingAttack(), 'private-run')
  assert.throws(() => readAttack({ game_over: true }))
  const result = readAttack({
    game_over: true, username: 'Ada', difficulty: 3, questions_solved: 7,
    leaderboard: [], is_valid: true, rank: 11,
  })
  assert.equal(result.rank, 11)
  assert.equal(result.is_time_attack, true)
  rememberAttack(null)
  assert.equal(pendingAttack(), null)
})

test('a finished or resumed Time Attack uses the final board and its matching solution', () => {
  const last_map = {
    q_num_var: 3, q_form: 'max', q_terms: [1, 3, 5], q_dont_cares: [7],
    q_groupings: [[0, 0, 0, 0, 1, 2, 2, 0]], expression: "(B')",
    submitted_answer: ' (b) ',
    feedback: { kind: 'wrong_values', missing: [1, 3, 5], extra: [0, 2, 4, 6] },
  }
  const result = {
    game_over: true, username: 'Ada', difficulty: 1, questions_solved: 1,
    leaderboard: [], is_valid: false, rank: null, last_map,
  }
  for (const previous of [undefined, question]) {
    const board = readAttack(result, previous).last_map
    const [group] = solutionGroups(board, board.q_groupings)
    assert.deepEqual(group.cells, [1, 3, 5, 7])
    assert.equal(group.term, board.expression)
    assert.equal(board.submitted_answer, ' (b) ')
    assert.deepEqual(board.feedback, last_map.feedback)
  }
  assert.equal(readAttack({ ...result, last_map: null }).last_map, null)
  assert.throws(() => readAttack({ ...result, last_map: { ...last_map, q_groupings: null } }))
})

test('in-page daily retries work when browser storage is unavailable', () => {
  const player = dailyAttempt('Grace')
  assert.equal(player.start().start_id, dailyAttempt('grace').start().start_id)
  player.remember('session')
  assert.equal(player.start().session_id, 'session')
  player.finish('session')
})
