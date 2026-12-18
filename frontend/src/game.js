// Convert server timestamps to the client's clock once per response. Calculating
// from an absolute time also handles throttled timers in background tabs.
export function localTimestamp(timestamp, serverTime, receivedAt) {
  const local = receivedAt + (Date.parse(timestamp) - Date.parse(serverTime))
  if (!Number.isFinite(local)) throw new Error('Missing game time. Please try again.')
  return local
}

export function remainingSeconds(deadline, now) {
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

// A reload must not restart the clock. Only keep the private run ID in
// this tab. Recover the score, question and deadline from Django.
function pendingRun(key) {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function rememberRun(key, id) {
  try {
    if (id) window.sessionStorage.setItem(key, id)
    else window.sessionStorage.removeItem(key)
  } catch {
    // The current page can still play if storage is disabled.
  }
}

export const pendingAttack = () => pendingRun('kmap.timeAttack')
export const rememberAttack = id => rememberRun('kmap.timeAttack', id)
export const pendingSurvival = () => pendingRun('kmap.survival')
export const rememberSurvival = id => rememberRun('kmap.survival', id)

function hasMap(data) {
  return [2, 3, 4, 5, 6].includes(data.q_num_var) && ['min', 'max'].includes(data.q_form) &&
    Array.isArray(data.q_terms) && Array.isArray(data.q_dont_cares) &&
    (!data.reverse || (typeof data.expression === 'string' && data.expression.trim().length > 0))
}

function hasPrompt(data) {
  if (!['optimize', 'error'].includes(data.mode)) return true
  return typeof data.expression === 'string' && data.expression.trim().length > 0 &&
    Array.isArray(data.display_groups) && data.display_groups.length >= 2 &&
    data.display_groups.every(group => Array.isArray(group) && group.length > 0 &&
      group.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 2 ** data.q_num_var))
}

export function readSurvival(data, receivedAt = Date.now()) {
  const invalid = 'Could not load Survival. Please try again.'
  if (!data?.username || !Number.isInteger(data.questions_solved) || data.questions_solved < 0 ||
      !Number.isInteger(data.lives) || data.lives < 0 || data.lives > 3) throw new Error(invalid)
  const last = data.last_map
  if (last && (!hasMap(last) || !last.expression || !Array.isArray(last.q_groupings) ||
      !hasPrompt(last))) throw new Error(invalid)
  if (data.game_over === true) {
    if (data.lives !== 0 || !Array.isArray(data.leaderboard)) throw new Error(invalid)
    return { ...data, is_survival: true }
  }
  if (!data.session_id || !Number.isInteger(data.question_id) || !data.lives ||
      ![1, 2, 3].includes(data.difficulty)) throw new Error(invalid)
  // A loss is a persistent review, with no running deadline to reconstruct.
  if (data.reviewing === true) {
    if (!last || data.previous?.question_id !== data.question_id || data.previous.correct !== false ||
        data.lives === 3) throw new Error(invalid)
    return { ...data, is_survival: true }
  }
  if (!['practice', 'reverse', 'optimize', 'error'].includes(data.mode) ||
      !Number.isFinite(data.time_limit) || data.time_limit <= 0 ||
      (data.mode === 'reverse') !== Boolean(data.reverse) || !hasMap(data) || !hasPrompt(data)) {
    throw new Error(invalid)
  }
  // Each issued question has its own full duration, even after a lost life.
  return {
    ...data, is_survival: true, q_groupings: [],
    deadline: localTimestamp(data.expires_at, data.server_time, receivedAt),
  }
}

export function readAttack(data, previous) {
  if (data?.game_over !== true) {
    const next = readQuestion(data, 'time-attack')
    // A slow answer response must never give the clock extra time. An
    // early finish response for the same question can still correct skew.
    if (previous?.session_id === next.session_id && previous.question_id !== next.question_id) {
      next.deadline = Math.min(previous.deadline, next.deadline)
    }
    return next
  }
  const board = data.last_map
  if (!data.username || !Number.isInteger(data.difficulty) ||
      !Array.isArray(data.leaderboard) || !Number.isInteger(data.questions_solved) ||
      typeof data.is_valid !== 'boolean' ||
      (board != null && (!hasMap(board) || !Array.isArray(board.q_groupings) || !board.expression))) {
    throw new Error('Could not load your result. Please try again.')
  }
  return { ...data, is_time_attack: true }
}

export function elapsedSeconds(startedAt, now) {
  return Math.max(0, Math.floor((now - startedAt) / 1000))
}

export function readQuestion(data, mode, receivedAt = Date.now()) {
  if (!data || (mode !== 'practice' && !data.username) || !Number.isInteger(data.difficulty) ||
      !hasMap(data) || !hasPrompt(data)) {
    throw new Error('Incomplete map. Please try again.')
  }
  const question = { ...data, q_groupings: data.q_groupings ?? [] }
  if (mode === 'practice') {
    if (!data.practice_token) throw new Error('Missing practice question. Please try again.')
    return question
  }
  if (!data.session_id) throw new Error('Missing game session. Please try again.')
  if (mode === 'timed') {
    return { ...question, startedAt: localTimestamp(data.time_started, data.server_time, receivedAt) }
  }
  if (!Number.isInteger(data.question_id) || !Number.isInteger(data.questions_solved)) {
    throw new Error('Incomplete Time Attack question. Please try again.')
  }
  return {
    ...question,
    is_time_attack: true,
    deadline: localTimestamp(data.expires_at, data.server_time, receivedAt),
  }
}

export function tutorialMap(numVar, form = 'min', cells = Array(2 ** numVar).fill(0)) {
  return {
    is_tutorial: true,
    q_num_var: numVar,
    q_form: form,
    q_terms: [],
    q_dont_cares: [],
    q_groupings: [],
    tutorial_cells: cells,
    tutorial_busy: true,
  }
}

// The grid is row-major within each 16-cell layer, with Gray-ordered axes.
const gray = [0, 1, 3, 2]
export function cellNumber(index, numVar) {
  const cols = numVar === 2 ? 2 : 4
  const layer = Math.floor(index / 16)
  const row = Math.floor((index % 16) / cols)
  const col = index % cols
  return layer * 16 + gray[row] * cols + gray[col]
}

export function tutorialTerms(cells, form, numVar) {
  const terms = []
  const dont_cares = []
  cells.forEach((value, index) => {
    const term = cellNumber(index, numVar)
    if (value === 'x') dont_cares.push(term)
    else if (value === (form === 'min' ? 1 : 0)) terms.push(term)
  })
  return { terms, dont_cares }
}
