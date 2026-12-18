import { cellNumber } from './game.js'
import { mapAxes } from './grouping.js'

const gray = [0, 1, 3, 2]

function checkSize(size) {
  if (!Number.isInteger(size) || size < 4 || size > 6) {
    throw new RangeError('The visualizer supports 4, 5 or 6 variables.')
  }
}

export function layersFor(size) {
  checkSize(size)
  const { layers } = mapAxes(size)
  // Stack in Gray order while retaining the map's binary layer IDs.
  return gray.slice(0, 2 ** layers.length).map(layer => {
    const bits = layer.toString(2).padStart(layers.length, '0')
    const label = [...layers].map((name, i) => `${name} = ${bits[i]}`).join(' · ')
    const cells = Array.from({ length: 16 }, (_, i) => cellNumber(layer * 16 + i, size))
    return { layer, label, cells }
  })
}

export function describeCell(size, id) {
  checkSize(size)
  if (!Number.isInteger(id) || id < 0 || id >= 2 ** size) {
    throw new RangeError('Select a cell on this map.')
  }
  const bits = id.toString(2).padStart(size, '0')
  return {
    row: gray.indexOf((id >> 2) & 3),
    col: gray.indexOf(id & 3),
    layer: Math.floor(id / 16),
    rowBits: bits.slice(-4, -2),
    colBits: bits.slice(-2),
    layerBits: bits.slice(0, -4),
    // Each single-bit flip moves along a column, row or layer axis.
    neighbors: Array.from({ length: size }, (_, bit) => id ^ (1 << bit)),
  }
}
