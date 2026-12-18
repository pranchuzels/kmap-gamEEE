import { analyzeGroup } from './grouping.js'

// Each solution is one example. Its group and literal counts set the
// minimum cost, so students can discover other equally short covers.
export const lessons = [
  {
    title: 'Find a pair',
    rule: 'Each cell represents one input combination. Drag over both 1s and choose Add group. A variable that changes inside the pair drops out of the expression.',
    objective: 'Group the two adjacent 1s. Watch which variable disappears.',
    hint: 'Read the column labels above the 1s. A changes, but the row stays the same.',
    explanation: "Both cells have B = 0, so the term is B'. The group includes both values of A, so A drops out.",
    board: { q_num_var: 2, q_form: 'min', q_terms: [0, 1], q_dont_cares: [] },
    solution: [[0, 1]],
  },
  {
    title: 'Make a group of four',
    rule: 'Group sizes must be powers of two. A group of four removes two variables. Select a square by dragging from one corner to the opposite corner.',
    objective: 'Cover all four 1s in one group to eliminate two variables.',
    hint: 'The middle columns are 01 and 11. Look at the bit they share in both rows.',
    explanation: 'The square includes both values of A and C. Only B stays at 1, so the whole group reduces to B.',
    board: { q_num_var: 3, q_form: 'min', q_terms: [1, 3, 5, 7], q_dont_cares: [] },
    solution: [[1, 3, 5, 7]],
  },
  {
    title: 'Join the edges',
    rule: 'Gray code orders the columns so neighboring labels differ in one bit. The last and first columns are neighbors too. Tap each end of the row, then add the pair.',
    objective: 'Make a pair from the 1s at opposite ends of the bottom row.',
    hint: 'Compare the first and last column labels, 00 and 10. Only one bit changes.',
    explanation: "Gray code makes the left and right edges neighbors. A changes, while B = 0 and C = 1 give B'C.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [4, 6], q_dont_cares: [] },
    solution: [[4, 6]],
  },
  {
    title: 'Connect four corners',
    rule: 'The top and bottom rows also touch. Tap each corner separately to select a square that crosses both edges.',
    objective: 'Wrap across both axes to make one group of four.',
    hint: 'Imagine the top and bottom edges touching. Now bring the left and right edges together.',
    explanation: "The corners form a square. A and C change independently. B and D both stay at 0, leaving B'D'.",
    board: { q_num_var: 4, q_form: 'min', q_terms: [0, 2, 8, 10], q_dont_cares: [] },
    solution: [[0, 2, 8, 10]],
  },
  {
    title: "Use don't-cares",
    rule: 'An X can be either 0 or 1. Use one when it makes a group larger. You can leave unused X cells uncovered.',
    objective: 'Use two X cells to turn the pair of 1s into a group of four.',
    hint: 'Try extending the pair across the row or into the row below. X cells are optional.',
    explanation: "The full top row gives C'. The square on the left gives A'. Both cover the 1s with one literal, and unused X cells can stay outside.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [0, 1], q_dont_cares: [2, 3, 4, 5] },
    solution: [[0, 1, 2, 3]],
  },
  {
    title: 'Overlap essential groups',
    rule: 'Groups may share cells. Add the first group, then select the next one, including any cells you need again. Each group should cover at least one new 1.',
    objective: 'Cover six 1s with two groups of four. A cell can belong to both.',
    hint: 'Cover the top-left 1 with its largest group. Then use the largest group containing a 1 in the bottom row.',
    explanation: "The top row gives C'. The middle square gives B. Each group covers 1s the other cannot reach, so both are essential. Their shared cells count toward both groups.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [0, 1, 2, 3, 5, 7], q_dont_cares: [] },
    solution: [[0, 1, 2, 3], [1, 3, 5, 7]],
  },
  {
    title: 'Group zeros for POS',
    rule: 'For a product of sums (POS), each group of 0s becomes a sum in parentheses. Its variables must make that sum zero on every cell in the group.',
    objective: 'Cover the 0s with two pairs to build a product of sums.',
    hint: 'A sum must be zero on its group. Keep a variable plain when it stays at 0 and complement it when it stays at 1.',
    explanation: "The top pair has A = 1 and C = 0, giving (A'+C). The bottom pair gives (A+C'). B changes within each pair. Multiply the two sums.",
    board: { q_num_var: 3, q_form: 'max', q_terms: [2, 3, 4, 5], q_dont_cares: [] },
    solution: [[2, 3], [4, 5]],
  },
  {
    title: 'Combine two layers',
    rule: 'A layer adds another input bit. Select matching rectangles on both maps before adding the group. When only that bit changes between layers, it drops out.',
    objective: 'Build one group of eight from matching squares on the two maps.',
    hint: 'Select the top-left square on each layer. Compare the A labels above the maps.',
    explanation: "Matching positions differ only in A. Joining the squares removes A along with C and E, which already change within each square. The result is B'D'.",
    board: { q_num_var: 5, q_form: 'min', q_terms: [0, 1, 4, 5, 16, 17, 20, 21], q_dont_cares: [] },
    solution: [[0, 1, 4, 5, 16, 17, 20, 21]],
  },
]

function literalCount(groups) {
  return groups.reduce((total, group) => total + Object.keys(group.fixed).length, 0)
}

export function checkLesson({ board, solution }, groups) {
  const checked = groups.map(group => analyzeGroup(board, group.cells))
  const invalid = checked.find(group => !group.valid)
  if (invalid) return { correct: false, message: invalid.message }

  const target = board.q_form === 'min' ? 1 : 0
  const covered = new Set(checked.flatMap(group => group.cells))
  const missing = board.q_terms.filter(i => !covered.has(i))
  if (missing.length) {
    const message = missing.length === 1
      ? `Cell ${missing[0]} still needs a group. Try sharing a neighbor with an existing group.`
      : `${missing.length} cells with a ${target} still need a group. Start with cell ${missing[0]}.`
    return { correct: false, message }
  }

  const example = solution.map(cells => analyzeGroup(board, cells))
  if (checked.length === example.length && literalCount(checked) === literalCount(example)) {
    return { correct: true, message: 'All required cells are covered with the fewest groups and literals.' }
  }

  const redundant = checked.findIndex((group, index) => group.cells.every(cell =>
    !board.q_terms.includes(cell) || checked.some((other, j) => j !== index && other.cells.includes(cell))
  ))
  if (redundant >= 0) {
    return { correct: false, message: `Remove group ${redundant + 1}. Its required cells are already covered.` }
  }
  const small = checked.findIndex(group => group.expansion)
  if (small >= 0) {
    return { correct: false, message: `Group ${small + 1} can grow. ${checked[small].message}` }
  }
  return { correct: false, message: 'All required cells are covered. Try a different overlap to shorten the expression.' }
}
