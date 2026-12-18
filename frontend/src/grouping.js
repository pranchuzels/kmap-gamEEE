import { cellNumber } from './game.js'

// A cell number stores layer bits first, followed by row and column bits.
export const bitOrder = { 2: 'BA', 3: 'CAB', 4: 'CDAB', 5: 'ADEBC', 6: 'BAEFCD' }
export const groupColor = index => `var(--group-${index % 8})`
const ascending = (a, b) => a - b

export function mapAxes(size) {
  const order = bitOrder[size]
  const columns = order.slice(size === 2 ? -1 : -2)
  const layers = order.slice(0, Math.max(0, size - 4))
  return { layers, rows: order.slice(layers.length, -columns.length), columns }
}

function invalid(message) {
  return { valid: false, message }
}

function cellNames(cells) {
  if (cells.length === 1) return `cell ${cells[0]}`
  if (cells.length <= 4) return `cells ${cells.join(', ')}`
  return `${cells.length} more cells`
}

function incompleteGroup(cells, changing, size, allowed, forbidden) {
  // A group must contain every combination of the bits that change.
  const missing = []
  for (let i = 0; i < size; i++) {
    if (((i ^ cells[0]) & ~changing) === 0 && !cells.includes(i)) missing.push(i)
  }
  const blocked = missing.find(i => !allowed.has(i))
  const reason = cells.length === 2
    ? 'A pair must differ in just one variable.'
    : (cells.length & (cells.length - 1)) !== 0
      ? 'The group size must be a power of two.'
      : 'Include every combination of the variables that change.'
  if (blocked !== undefined) {
    return invalid(`${reason} This shape would include a ${forbidden} in cell ${blocked}. Try a smaller group.`)
  }
  return invalid(`${reason} Add ${cellNames(missing)} to complete a group of ${cells.length + missing.length}.`)
}

export function analyzeGroup(board, ids) {
  const { q_num_var: n, q_form: form, q_terms: terms, q_dont_cares: xs = [] } = board
  const order = bitOrder[n]
  if (!Number.isInteger(n) || !order || !['min', 'max'].includes(form)) {
    return invalid('Choose a map with 2 to 6 variables and SOP or POS.')
  }
  const target = form === 'min' ? 1 : 0
  if (!Array.isArray(ids) || !ids.length) return invalid(`Start by selecting a ${target}.`)
  if (ids.some(i => !Number.isInteger(i) || i < 0 || i >= 2 ** n)) return invalid('Select cells on this map.')
  if (new Set(ids).size !== ids.length) return invalid('Count each cell only once per group.')

  const cells = [...ids].sort(ascending)
  const allowed = new Set([...terms, ...xs])
  const blocked = cells.find(i => !allowed.has(i))
  if (blocked !== undefined) {
    return invalid(`Cell ${blocked} is a ${1 - target}. Group only ${target}s and optional X cells.`)
  }
  if (!cells.some(i => terms.includes(i))) return invalid(`A group of X cells needs at least one ${target}.`)

  const changing = cells.reduce((mask, i) => mask | (i ^ cells[0]), 0)
  const eliminated = []
  const fixed = {}
  let expansion = null
  let message = 'This group cannot grow any larger.'
  for (const name of [...order].sort()) {
    const bit = 1 << (n - 1 - order.indexOf(name))
    if (changing & bit) {
      eliminated.push(name)
      continue
    }
    fixed[name] = cells[0] & bit ? 1 : 0
    // Doubling a cube flips one fixed variable in every selected cell.
    const partner = cells.map(i => i ^ bit)
    if (!partner.every(i => allowed.has(i))) continue
    const usesX = partner.some(i => xs.includes(i))
    if (!expansion || usesX) {
      expansion = [...cells, ...partner].sort(ascending)
      message = `${usesX ? 'X cells can help. ' : ''}Add ${cellNames(partner)} to remove ${name}.`
    }
  }
  if (cells.length !== 2 ** eliminated.length) {
    return incompleteGroup(cells, changing, 2 ** n, allowed, 1 - target)
  }

  const literals = Object.entries(fixed).map(([name, value]) => value === target ? name : name + "'")
  const term = !literals.length ? String(target)
    : form === 'min' ? literals.join('') : `(${literals.join('+')})`
  return { valid: true, message, cells, term, eliminated, fixed, expansion }
}

export function groupExpression(board, groups) {
  return groups.map(group => group.term).join(board.q_form === 'min' ? ' + ' : ' ')
}

function spans(axis) {
  // A wrap on a four-cell Gray axis splits the group at the 00/10 seam.
  if (axis.size === 2 && axis.has(0) && axis.has(3)) return [[0, 1], [3, 1]]
  return [[Math.min(...axis), axis.size]]
}

export function groupingsFor(board, groups) {
  const n = board.q_num_var
  const columns = n === 2 ? 2 : 4
  const pieces = []
  groups.forEach(({ cells }, index) => {
    const selected = new Set(cells)
    const layers = new Map()
    for (let position = 0; position < 2 ** n; position++) {
      if (!selected.has(cellNumber(position, n))) continue
      const layer = Math.floor(position / 16)
      if (!layers.has(layer)) layers.set(layer, { rows: new Set(), cols: new Set() })
      const { rows, cols } = layers.get(layer)
      rows.add(Math.floor((position % 16) / columns))
      cols.add(position % columns)
    }

    for (const [layer, { rows, cols }] of layers) {
      const vertical = spans(rows)
      const horizontal = spans(cols)
      const wrap = (vertical.length - 1) * 2 + (horizontal.length - 1)
      let part = 0
      for (const [top, height] of vertical) {
        for (const [left, width] of horizontal) {
          // Kmap's corner anchors point toward the opposite corner.
          const anchor = wrap === 3 ? 3 - part : part
          pieces.push([index, wrap, anchor, top, left, height, width, layer])
          part++
        }
      }
    }
  })
  return pieces
}
