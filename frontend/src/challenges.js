import { reverseSubmission } from './reverseDrawing.js'
import { expressionLabels } from './submittedGroups.js'
import { cellNumber, tutorialTerms } from './game.js'

export const challengeNames = {
  practice: 'Simplify the map', reverse: 'Reverse K-map', optimize: 'Optimize it', error: 'Error finder',
}

// Error finder can pair several labels with the wrong outlines. Keep the
// supplied geometry independent of the expression throughout play and review.
export function promptGroups(board) {
  if (!board.display_groups) return []
  const labels = expressionLabels(board.prompt_expression ?? board.expression, board.q_form)
  return board.display_groups.map((cells, i) => ({ cells, term: labels[i] }))
}

// The editor stores the visible grid in Gray order. Painting, grading and
// grouping use the cell numbers printed on the map.
export function emptyMap(game) {
  return Array.from({ length: 2 ** game.q_num_var }, (_, position) =>
    game.q_dont_cares.includes(cellNumber(position, game.q_num_var)) ? 'x' : '')
}

export function paintMap(cells, size, selected, value) {
  return cells.map((current, position) => {
    if (current === 'x' || !selected.includes(cellNumber(position, size))) return current
    return selected.length === 1 && current === value ? '' : value
  })
}

export function studentBoard(game, cells) {
  const { terms } = tutorialTerms(cells, game.q_form, game.q_num_var)
  return { ...game, tutorial_cells: cells, q_terms: terms, q_groupings: [] }
}

export function submissionFor(game, typed, editor, picks) {
  if (game.mode === 'error') {
    if (!Array.isArray(picks) || !picks.length || new Set(picks).size !== picks.length ||
        !picks.every(i => Number.isInteger(i) && i >= 0 && i < game.display_groups.length)) return null
    return { error_indices: [...picks].sort((a, b) => a - b) }
  }
  if (game.reverse) {
    return editor.groups.length && !editor.pending ? reverseSubmission(editor.groups) : null
  }
  const answer = typed.trim()
  if (!answer) return null
  if (game.mode === 'optimize') {
    if (!game.tutorial_cells || game.tutorial_cells.includes('')) return null
    return { answer, map_terms: game.q_terms }
  }
  return { answer }
}
