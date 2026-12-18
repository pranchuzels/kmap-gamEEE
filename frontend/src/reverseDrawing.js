import { expressionLabels } from './submittedGroups.js'

// The term's position identifies its color. The group's position is its
// number in the student's drawing order, which can change after removal.
export function drawingPlan(board, groups, chosen, editing) {
  if (!board.reverse || !board.expression) return null
  const terms = expressionLabels(board.expression, board.q_form).map((term, termIndex) => ({
    term, termIndex, groupIndex: groups.findIndex(g => g.termIndex === termIndex),
  }))
  const next = terms.find(t => t.groupIndex === -1)
  const selected = terms[groups[editing]?.termIndex] ??
    (terms[chosen]?.groupIndex === -1 ? terms[chosen] : next)
  return { terms, selected }
}

export function reverseSubmission(groups) {
  return {
    groups: groups.map(g => g.cells),
    term_indices: groups.map(g => g.termIndex),
  }
}
