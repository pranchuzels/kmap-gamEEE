import { cellNumber } from '../game.js'

// Positions are row-major in the displayed grid. Selections use term numbers.
export function selectRectangle(selected, start, end, numVar) {
  const cells = new Set(selected)
  if (start === end) {
    const term = cellNumber(start, numVar)
    if (cells.has(term)) cells.delete(term)
    else cells.add(term)
  } else {
    const cols = numVar === 2 ? 2 : 4
    const x1 = start % cols
    const x2 = end % cols
    const y1 = Math.floor((start % 16) / cols)
    const y2 = Math.floor((end % 16) / cols)
    const first = Math.floor(start / 16)
    const last = Math.floor(end / 16)
    // A cross-layer drag repeats the rectangle in all layers matching the
    // endpoints' common bits. Opposite corners of a six-variable map use all four.
    const fixed = ~(first ^ last)
    for (let layer = 0; layer < Math.ceil(2 ** numVar / 16); layer++) {
      if ((layer & fixed) !== (first & fixed)) continue
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
          cells.add(cellNumber(layer * 16 + y * cols + x, numVar))
        }
      }
    }
  }
  return [...cells].sort((a, b) => a - b)
}

export function neighbor(position, key, numVar) {
  const cols = numVar === 2 ? 2 : 4
  const size = Math.min(2 ** numVar, 16)
  const layer = position - position % size
  const row = position - position % cols
  switch (key) {
    case 'ArrowLeft': return row + (position + cols - 1) % cols
    case 'ArrowRight': return row + (position + 1) % cols
    case 'ArrowUp': return layer + (position + size - cols) % size
    case 'ArrowDown': return layer + (position + cols) % size
    case 'Home': return row
    case 'End': return row + cols - 1
    default: return null
  }
}

function sharedBorder(a, b) {
  const columnsOverlap = a.col < b.right && a.right > b.col
  const rowsOverlap = a.row < b.bottom && a.bottom > b.row
  return (columnsOverlap && (a.row === b.row || a.bottom === b.bottom)) ||
    (rowsOverlap && (a.col === b.col || a.right === b.right))
}

// Both the backend and the grouping editor split seam-crossing groups into
// rectangular pieces. Leave the outward edges open and offset coincident lines.
export function groupPieces(groupings, layer, pinned = null) {
  const pieces = []
  const firstPiece = new Map()
  groupings.forEach(([group], i) => {
    if (!firstPiece.has(group)) firstPiece.set(group, i)
  })
  const start = firstPiece.get(pinned) ?? 0
  for (const [i, [group, wrap, , row, col, height, width, plane]] of groupings.entries()) {
    if (plane !== layer) continue
    // Give each group one tab stop. Rotate only the paint order so repeated
    // clicks on a shared cell reach every group without moving keyboard focus.
    const first = firstPiece.get(group) === i
    const order = (firstPiece.get(group) - start + groupings.length) % groupings.length
    const open = []
    if (wrap & 1) open.push(col === 0 ? 'left' : 'right')
    if (wrap & 2) open.push(row === 0 ? 'top' : 'bottom')
    const piece = { group, first, order, row, col, bottom: row + height, right: col + width, open: open.join(' '), lane: 0 }
    const occupied = pieces.filter(other => sharedBorder(piece, other)).map(other => other.lane)
    while (occupied.includes(piece.lane)) piece.lane++
    pieces.push(piece)
  }
  return pieces
}

// Use the topmost outline when hovering over an editable cell's center.
export function groupAtCell(pieces) {
  let top
  for (const piece of pieces) {
    if (!top || piece.order > top.order) top = piece
  }
  return top?.group
}
