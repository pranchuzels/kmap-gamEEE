import { cellNumber } from './game.js'
import { analyzeGroup } from './grouping.js'

export function solutionGroups(board, pieces) {
  const groups = []
  const cols = board.q_num_var === 2 ? 2 : 4
  for (const [id, , , row, col, height, width, layer] of pieces) {
    const cells = groups[id] ??= []
    for (let r = row; r < row + height; r++) {
      for (let c = col; c < col + width; c++) {
        cells.push(cellNumber(layer * 16 + r * cols + c, board.q_num_var))
      }
    }
  }
  return groups.map(cells => analyzeGroup(board, cells))
}

export function coverage(board, groups) {
  const covered = new Set(groups.flatMap(group => group.cells))
  return board.q_terms.filter(id => !covered.has(id))
}

export function completedLessons(count) {
  try {
    const list = JSON.parse(localStorage.getItem('kmap.lessons.v1'))
    if (Array.isArray(list)) return new Set(list.filter(i => Number.isInteger(i) && i >= 0 && i < count))
  } catch {
    // The in-memory set still works when storage is unavailable.
  }
  return new Set()
}

export function saveLessons(done) {
  try {
    localStorage.setItem('kmap.lessons.v1', JSON.stringify([...done]))
  } catch {
    // Storage is optional.
  }
}

export function firstIncomplete(done, count) {
  for (let i = 0; i < count; i++) if (!done.has(i)) return i
  return 0
}
