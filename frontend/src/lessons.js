import { analyzeGroup } from './grouping.js'
import { expressionGroups } from './submittedGroups.js'

// progressId is the original zero-based index in kmap.lessons.v1. It stays
// with the lesson when the teaching order changes. Each forward group has
// its own prompts for choosing a starting cell and building the full shape.
export const lessons = [
  {
    progressId: 0,
    title: 'Find a pair',
    rule: 'Each cell represents one input combination. Drag over both 1s and choose Add group. A variable that changes inside the pair drops out of the expression.',
    objective: 'Group the two adjacent 1s. Watch which variable disappears.',
    clues: [{
      focus: 'Look along the row for a neighboring 1. Compare the column labels.',
      shape: 'Select the two 1s together. A changes across the pair. Which row label stays fixed?',
    }],
    explanation: "Both cells have B = 0, so the term is B'. The group includes both values of A, so A drops out.",
    board: { q_num_var: 2, q_form: 'min', q_terms: [0, 1], q_dont_cares: [] },
    solution: [[0, 1]],
  },
  {
    progressId: 1,
    title: 'Make a group of four',
    rule: 'Group sizes must be powers of two. A group of four removes two variables. Select a square by dragging from one corner to the opposite corner.',
    objective: 'Cover all four 1s in one group to eliminate two variables.',
    clues: [{
      focus: 'Compare the two middle columns, 01 and 11. Which bit do they share?',
      shape: 'Use both rows of those columns. The square lets two variables change independently.',
    }],
    explanation: 'The square includes both values of A and C. Only B stays at 1, so the whole group reduces to B.',
    board: { q_num_var: 3, q_form: 'min', q_terms: [1, 3, 5, 7], q_dont_cares: [] },
    solution: [[1, 3, 5, 7]],
  },
  {
    progressId: 2,
    title: 'Join the edges',
    rule: 'Gray code orders the columns so neighboring labels differ in one bit. The last and first columns are neighbors too. Tap each end of the row, then add the pair.',
    objective: 'Make a pair from the 1s at opposite ends of the bottom row.',
    clues: [{
      focus: 'Look across the boundary of this row. How many bits differ between columns 00 and 10?',
      shape: 'Tap the first and last cells in the bottom row. Gray code makes them neighbors.',
    }],
    explanation: "Gray code makes the left and right edges neighbors. A changes, while B = 0 and C = 1 give B'C.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [4, 6], q_dont_cares: [] },
    solution: [[4, 6]],
  },
  {
    progressId: 3,
    title: 'Connect four corners',
    rule: 'The top and bottom rows also touch. Tap each corner separately to select a square that crosses both edges.',
    objective: 'Wrap across both axes to make one group of four.',
    clues: [{
      focus: 'Imagine the left and right edges touching. Which other corner is now beside this one?',
      shape: 'Join the top and bottom edges too. Tap all four corners to make a single square.',
    }],
    explanation: "The corners form a square. A and C change independently. B and D both stay at 0, leaving B'D'.",
    board: { q_num_var: 4, q_form: 'min', q_terms: [0, 2, 8, 10], q_dont_cares: [] },
    solution: [[0, 2, 8, 10]],
  },
  {
    progressId: 4,
    title: "Use don't-cares",
    rule: 'An X can be either 0 or 1. Use one when it makes a group larger. You can leave unused X cells uncovered.',
    objective: 'Use two X cells to turn the pair of 1s into a group of four.',
    clues: [{
      focus: 'Find the other 1. Which X cells could double the size of that pair?',
      shape: 'Use two X cells to fill the top row. Extending the pair into the row below also works.',
    }],
    explanation: "The full top row gives C'. The square on the left gives A'. Both cover the 1s with one literal, and unused X cells can stay outside.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [0, 1], q_dont_cares: [2, 3, 4, 5] },
    solution: [[0, 1, 2, 3]],
  },
  {
    progressId: 5,
    title: 'Overlap essential groups',
    rule: 'Groups may share cells. Add the first group, then select the next one, including any cells you need again. Each group should cover at least one new 1.',
    objective: 'Cover six 1s with two groups of four. A cell can belong to both.',
    clues: [
      {
        focus: 'Look along the top row. How far can you extend a group without crossing a 0?',
        shape: 'Use the full top row. Its middle two cells can also belong to another group.',
      },
      {
        focus: 'Look above the bottom pair. You can reuse 1s that belong to another group.',
        shape: 'Select the two middle columns in both rows. This square overlaps the top row in two places.',
      },
    ],
    explanation: "The top row gives C'. The middle square gives B. Each group covers 1s the other cannot reach, so both are essential. Their shared cells count toward both groups.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [0, 1, 2, 3, 5, 7], q_dont_cares: [] },
    solution: [[0, 1, 2, 3], [1, 3, 5, 7]],
  },
  {
    progressId: 8,
    title: 'Reverse a K-map',
    rule: "Read one SOP term at a time. A plain B means B = 1. The prime in A' means A = 0. If a variable is missing from the term, include both of its values in the group.",
    objective: 'Select each term and draw its group on the blank map. The two groups share one cell.',
    explanation: "A'B fixes A = 0 and B = 1, so it fills column 01 in both rows. BC fixes B = 1 and C = 1, so it fills columns 01 and 11 in the bottom row. Cell 5 belongs to both pairs.",
    board: { q_num_var: 3, q_form: 'min', q_terms: [1, 5, 7], q_dont_cares: [], reverse: true, expression: "A'B + BC" },
    solution: [[1, 5], [5, 7]],
  },
  {
    progressId: 6,
    title: 'Group zeros for POS',
    rule: 'For a product of sums (POS), each group of 0s becomes a sum in parentheses. Its variables must make that sum zero on every cell in the group.',
    objective: 'Cover the 0s with two pairs to build a product of sums.',
    clues: [
      {
        focus: 'For POS, group the 0s. Which 0 is next to this one in the top row?',
        shape: 'Select the top pair. To make its sum zero, complement the variable fixed at 1.',
      },
      {
        focus: 'Find the neighboring 0 in the bottom row. Which column bit changes?',
        shape: 'Select the bottom pair. In a POS sum, leave the variable fixed at 0 uncomplemented.',
      },
    ],
    explanation: "The top pair has A = 1 and C = 0, giving (A'+C). The bottom pair gives (A+C'). B changes within each pair. Multiply the two sums.",
    board: { q_num_var: 3, q_form: 'max', q_terms: [2, 3, 4, 5], q_dont_cares: [] },
    solution: [[2, 3], [4, 5]],
  },
  {
    progressId: 7,
    title: 'Combine two layers',
    rule: 'A layer adds another input bit. Select matching rectangles on both maps before adding the group. When only that bit changes between layers, it drops out.',
    objective: 'Build one group of eight from matching squares on the two maps.',
    clues: [{
      focus: 'Find the same position on the other map. Compare the A labels above the maps.',
      shape: 'Select the top-left square on each layer before adding the group. Joining both squares eliminates A.',
    }],
    explanation: "Matching positions differ only in A. Joining the squares removes A along with C and E, which already change within each square. The result is B'D'.",
    board: { q_num_var: 5, q_form: 'min', q_terms: [0, 1, 4, 5, 16, 17, 20, 21], q_dont_cares: [] },
    solution: [[0, 1, 4, 5, 16, 17, 20, 21]],
  },
  {
    progressId: 9,
    title: 'Solve a six-variable map',
    rule: 'B and A identify each of the four layers. Within a layer, EF labels the rows and CD labels the columns. Select matching squares across layers before choosing Add group.',
    objective: 'Make one group of 16 across all four layers and one group of 8 across two layers.',
    clues: [
      {
        focus: 'Find the same position on all four layers. Which neighboring 1s also repeat on every layer?',
        shape: 'Select the top-right 2×2 square on every layer. This group spans all four combinations of B and A.',
      },
      {
        focus: 'Compare the layers with B = 1. Which extra column of 1s appears on both?',
        shape: 'Use the top two rows and the middle two columns on both B = 1 layers. Share four cells with the larger group.',
      },
    ],
    explanation: "The four top-right squares keep C = 1 and E = 0. Both layer bits change, leaving CE'. The middle squares share four cells with the first group. A changes between their layers, while B = 1, D = 1 and E = 0 give BDE'.",
    board: {
      q_num_var: 6, q_form: 'min', q_dont_cares: [],
      q_terms: [2, 3, 6, 7, 18, 19, 22, 23, 33, 34, 35, 37, 38, 39, 49, 50, 51, 53, 54, 55],
    },
    solution: [
      [2, 3, 6, 7, 18, 19, 22, 23, 34, 35, 38, 39, 50, 51, 54, 55],
      [33, 35, 37, 39, 49, 51, 53, 55],
    ],
  },
]

function literalCount(groups) {
  return groups.reduce((total, group) => total + Object.keys(group.fixed).length, 0)
}

function checkReverse(board, groups) {
  const terms = expressionGroups(board.q_num_var, board.q_form, board.expression)
  const drawn = new Set()
  for (const { termIndex, cells } of groups) {
    const target = terms[termIndex]
    if (!Number.isInteger(termIndex) || !target) {
      return { correct: false, message: 'Select a term in the expression before drawing its group.' }
    }
    if (drawn.has(termIndex)) {
      return { correct: false, message: `Keep just one group for ${target.term}.` }
    }
    if (!Array.isArray(cells) || new Set(cells).size !== cells.length) {
      return { correct: false, message: `Select each cell of ${target.term} once.` }
    }
    const match = terms.find(t => t.cells.length === cells.length && t.cells.every(id => cells.includes(id)))
    if (match && match !== target) {
      return { correct: false, message: `The group assigned to ${target.term} matches ${match.term}. Check which term you selected.` }
    }
    if (!match) {
      const extra = cells.find(id => !target.cells.includes(id))
      if (extra !== undefined) {
        const fixed = Object.entries(target.fixed).map(([name, bit]) => `${name} = ${bit}`).join(' and ')
        return { correct: false, message: `Check cell ${extra}. Every cell in ${target.term} needs ${fixed}.` }
      }
      const free = target.eliminated.join(' and ')
      return { correct: false, message: `${target.term} leaves ${free} free. Include both values of ${free}, even if the groups overlap.` }
    }
    drawn.add(termIndex)
  }
  const missing = terms.find((_, i) => !drawn.has(i))
  if (missing) return { correct: false, message: `Select ${missing.term} and draw its group.` }
  return { correct: true, message: 'Each group matches its term, including the shared cell.' }
}

export function checkLesson({ board, solution }, groups) {
  if (board.reverse) return checkReverse(board, groups)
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
