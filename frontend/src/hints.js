import { analyzeGroup, bitOrder, mapAxes } from './grouping.js'
import { coverage, solutionGroups } from './learning.js'
import { checkLesson } from './lessons.js'
import { expressionGroups } from './submittedGroups.js'

const sameCells = (a, b) => a.length === b.length && a.every(cell => b.includes(cell))

// Each choice of free bits describes one cube through the starting cell.
// This also covers wraparound and groups that cross 5- and 6-variable layers.
function largestGroup(board, cell, remaining, solution, allowed) {
  const size = 2 ** board.q_num_var
  let best = []
  let bestScore = -1
  for (let free = 0; free < size; free++) {
    const cells = []
    for (let i = 0; i < size; i++) {
      if (((i ^ cell) & ~free) === 0) cells.push(i)
    }
    if (cells.length < best.length || !cells.every(i => allowed.has(i))) continue
    // Prefer a group from a minimum solution, then more uncovered cells.
    const preferred = solution.some(group => sameCells(group.cells, cells))
    const score = (preferred ? size : 0) + cells.filter(i => remaining.includes(i)).length
    if (cells.length > best.length || score > bestScore) {
      best = cells
      bestScore = score
    }
  }
  return analyzeGroup(board, best)
}

function nextTarget(board, groups, typed, termIndex) {
  const xs = board.q_dont_cares ?? []
  if (board.reverse) {
    const prompt = expressionGroups(board.q_num_var, board.q_form, board.expression)
    const index = termIndex ?? prompt.findIndex((term, i) => !groups.some(g =>
      (g.termIndex == null || g.termIndex === i) && sameCells(g.cells, term.cells)
    ))
    if (!prompt[index]) return null
    const group = { ...prompt[index], termIndex: index }
    const covered = new Set(groups.flatMap(g => g.cells))
    const required = group.cells.filter(i => !xs.includes(i))
    return { group, cell: required.find(i => !covered.has(i)) ?? required[0] ?? group.cells[0] }
  }

  const allowed = new Set([...board.q_terms, ...xs])
  const written = expressionGroups(board.q_num_var, board.q_form, typed)
    .filter(g => g.cells.every(i => allowed.has(i)))
  const remaining = coverage(board, [...groups, ...written])
  if (!remaining.length) return null
  // Start away from intersections so a hint is useful even when terms overlap.
  const solution = solutionGroups(board, board.q_groupings ?? [])
  const exclusive = remaining.filter(i => solution.filter(g => g.cells.includes(i)).length === 1)
  const candidates = [...exclusive, ...remaining.filter(i => !exclusive.includes(i))]
  let fallback
  for (const cell of candidates) {
    const group = largestGroup(board, cell, remaining, solution, allowed)
    if (!solution.length || solution.some(g => sameCells(g.cells, group.cells))) return { cell, group }
    // A locally largest cube isn't necessarily part of a minimum cover.
    // Look for a better starting cell before committing to it.
    fallback ??= { cell, group }
  }
  return fallback
}

// Keep all four steps anchored to the same term or cell, even if a student draws
// or types in between. Re-evaluate coverage when starting the next hint.
function advanceHint(previous, chooseTarget) {
  if (previous?.group && previous.step < 4) return { ...previous, step: previous.step + 1 }
  const seen = previous?.group ? [...previous.seen, previous.group] : previous?.seen ?? []
  const target = chooseTarget(seen)
  return { ...target, step: target ? 1 : 0, seen }
}

export function nextHint(board, groups, typed, previous, termIndex) {
  if (board.mode === 'error') {
    // Review numbered pairs in order, even if outlines overlap or the student
    // has already selected a group. The second step checks the label alone.
    if (previous?.step === 0) return previous
    if (previous?.step === 1) return { ...previous, step: 2 }
    const index = (previous?.group?.termIndex ?? -1) + 1
    const term = expressionGroups(board.q_num_var, board.q_form, board.prompt_expression ?? board.expression)[index]
    if (!term || !board.display_groups[index]) return { step: 0 }
    return { step: 1, group: { ...term, termIndex: index } }
  }
  return advanceHint(previous, seen =>
    nextTarget(board, [...groups, ...seen], typed, previous?.group ? undefined : termIndex)
  )
}

export function nextLessonHint(lesson, groups, previous, termIndex) {
  const { board, solution, clues } = lesson
  if (board.reverse) return nextHint(board, groups, '', previous, termIndex)
  return advanceHint(previous, seen => {
    const work = [...groups, ...seen]
    const remaining = coverage(board, work)
    // A pair may cover every 1 and still need to grow using X cells. Stop
    // for any correct cover, including one that uses different X cells.
    if (!remaining.length && checkLesson(lesson, groups).correct) return null
    const pending = solution.filter(cells => !work.some(group => sameCells(cells, group.cells)))
    const cells = pending.find(ids => ids.some(id => remaining.includes(id))) ?? pending[0]
    if (!cells) return null
    // Prefer a cell unique to this group, away from any overlap.
    const required = cells.filter(id => board.q_terms.includes(id))
    const exclusive = required.filter(id => !solution.some(other => other !== cells && other.includes(id)))
    const cell = exclusive.find(id => remaining.includes(id)) ?? required.find(id => remaining.includes(id))
      ?? exclusive[0] ?? required[0]
    return { cell, group: analyzeGroup(board, cells), clue: clues[solution.indexOf(cells)] }
  })
}

function reverseHint(board, { step, cell, group }) {
  const { term, fixed, eliminated, cells } = group
  const sop = board.q_form === 'min'
  const target = sop ? 1 : 0
  if (step === 1) {
    const rule = sop
      ? 'A product is 1 only when each literal is 1.'
      : 'A sum is 0 only when each literal is 0.'
    const complement = Object.keys(fixed).find(name => fixed[name] !== target)
    const question = complement
      ? `What value of ${complement} makes ${complement}' equal ${target}?`
      : 'Which variables appear in this term?'
    return { cells: [], message: `Start with ${term}. ${rule} ${question}` }
  }
  if (step === 2) {
    const bits = Object.entries(fixed).map(([name, bit]) => `${name}=${bit}`)
    const values = bits.length ? `Set ${bits.join(', ')}.` : 'No variables are fixed.'
    let size = 'Every variable is fixed, so the group has one cell.'
    if (eliminated.length === 1) {
      size = `${eliminated[0]} can be 0 or 1. Include both cells.`
    } else if (eliminated.length > 1) {
      const names = new Intl.ListFormat('en').format(eliminated)
      size = `${names} can each be 0 or 1, giving ${cells.length} cells.`
    }
    return { cells: [], message: `${values} ${size}` }
  }
  if (step === 3) {
    // Cell numbers encode the axis labels directly, even across a Gray-code seam.
    const { layers, rows, columns } = mapAxes(board.q_num_var)
    const bits = cell.toString(2).padStart(board.q_num_var, '0')
    const layer = [...layers].map((name, i) => `${name}=${bits[i]}`).join(', ')
    const row = bits.slice(layers.length, -columns.length)
    const column = bits.slice(-columns.length)
    const where = layer ? `On the layer with ${layer}, find` : 'Find'
    return { cells: [cell], message: `${where} row ${rows}=${row} and column ${columns}=${column}. They meet at cell ${cell}.` }
  }
  if (board.mode === 'optimize') {
    const matching = cells.filter(i => !board.q_dont_cares.includes(i))
    const where = matching.length === 1 ? 'cell' : 'cells'
    return { cells: matching, message: `For ${term}, put ${target} in the highlighted ${where}. Keep any values you already marked for other terms.` }
  }
  if (cells.length === 1) return { cells, message: `Only cell ${cell} matches ${term}. It forms a group on its own.` }
  const count = cells.length === 2 ? 'both' : `all ${cells.length}`
  const action = `Group ${count} highlighted cells for ${term}.`
  const includeX = cells.some(i => board.q_dont_cares?.includes(i))
  return { cells, message: includeX ? `${action} Include any highlighted X because it matches the term.` : action }
}

function errorHint(board, { group, step }) {
  if (!group) return { cells: [], message: 'You’ve reviewed every group. Check that you selected all the errors.' }
  const { termIndex: groupIndex, term, fixed } = group
  const pair = { groupIndex, groupCount: board.display_groups.length, label: term }
  const target = board.q_form === 'min' ? 1 : 0
  if (step === 1) {
    const cells = board.display_groups[groupIndex]
    const allowed = board.q_dont_cares?.length ? `${target}s or Xs, with at least one ${target}` : `${target}s`
    const message = cells.length === 1
      ? `Does cell ${cells[0]} contain a ${target}? Read its variable values from the map.`
      : `Does the outline contain only ${allowed}? Which variables stay fixed across all ${cells.length} cells?`
    return { ...pair, cells, message }
  }
  const values = Object.entries(fixed).map(([name, bit]) => `${name}=${bit}`)
  const rule = values.length ? `The label requires ${values.join(', ')}.` : 'The label covers the whole map.'
  return {
    ...pair, cells: group.cells,
    message: `${rule} Do the dashed cells match the colored outline exactly? Select this group if either check fails.`,
  }
}

export function describeHint(board, hint) {
  if (board.mode === 'error') return errorHint(board, hint)
  const { cell, step, group, clue } = hint
  if (!group) {
    if (board.reverse && board.mode === 'optimize') {
      return { cells: [], message: `You've checked every term. Fill any remaining blanks with ${board.q_form === 'min' ? 0 : 1}.` }
    }
    const message = board.reverse
      ? 'Every term has a group in your drawings or earlier hints. Check your drawings against the expression.'
      : 'Your work and earlier hints cover all required cells. Check for groups you can enlarge or remove.'
    return { cells: [], message }
  }
  if (board.reverse) return reverseHint(board, hint)
  if (step === 1) {
    const focus = clue?.focus ?? `Look for a group of ${board.q_form === 'min' ? '1s' : '0s'} that includes it.`
    return { cells: [cell], message: `Start with cell ${cell}. ${focus}` }
  }
  const { cells, term, fixed } = group
  if (step === 2) {
    const partner = cells.find(i => i !== cell && ((i ^ cell) & ((i ^ cell) - 1)) === 0)
    if (partner === undefined) {
      return { cells: [cell], message: `Cell ${cell} stands alone. Try a one-cell group.` }
    }
    const changed = clue ? bitOrder[board.q_num_var].at(-1 - Math.log2(cell ^ partner)) : 'one variable'
    return {
      cells: [cell, partner],
      message: `Try pairing cells ${cell} and ${partner}. Only ${changed} changes between them.`,
    }
  }
  if (step === 3) {
    const count = cells.length === 1 ? 'one cell' : `${cells.length} cells`
    return { cells, message: clue?.shape ?? `The largest group you can draw around cell ${cell} contains ${count}.` }
  }
  const bits = Object.entries(fixed).map(([name, bit]) => `${name}=${bit}`)
  const message = bits.length
    ? `${bits.join(', ')} ${bits.length === 1 ? 'stays' : 'stay'} fixed.`
    : 'All variables change.'
  return { cells, term, message }
}
