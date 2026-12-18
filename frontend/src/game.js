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
const attackKey = 'kmap.timeAttack'
export function pendingAttack() {
  try {
    return window.sessionStorage.getItem(attackKey)
  } catch {
    return null
  }
}

export function rememberAttack(id) {
  try {
    if (id) window.sessionStorage.setItem(attackKey, id)
    else window.sessionStorage.removeItem(attackKey)
  } catch {
    // The current page can still play if storage is disabled.
  }
}

function hasMap(data) {
  return [2, 3, 4, 5, 6].includes(data.q_num_var) && ['min', 'max'].includes(data.q_form) &&
    Array.isArray(data.q_terms) && Array.isArray(data.q_dont_cares)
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
  if (!data || (mode !== 'practice' && !data.username) || !Number.isInteger(data.difficulty) || !hasMap(data)) {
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
