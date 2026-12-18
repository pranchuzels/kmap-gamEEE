import { makeSurface, tileColors } from './mapSurface.js'
import { mapAxes } from './grouping.js'

const colors = tileColors.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)))
const curved = [0, .006, .018, .031, ...Array.from({ length: 15 }, (_, i) => (i + 1) / 16), .969, .982, .994, 1]
const straight = [0, .012, .04, .96, .988, 1]

// Depth and cell ID are written together so even a tile visible through
// the hole in the torus can be picked accurately, without a WebGL context.
function triangle(frame, a, b, c, color, id) {
  const { width, height, depth, cells, pixels } = frame
  const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y
  const det = bx * cy - by * cx
  if (Math.abs(det) < 1e-6) return
  const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)))
  const right = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)))
  const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)))
  const bottom = Math.min(height - 1, Math.floor(Math.max(a.y, b.y, c.y)))
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const u = ((x - a.x) * cy - (y - a.y) * cx) / det
      const v = ((y - a.y) * bx - (x - a.x) * by) / det
      const w = 1 - u - v
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
      const i = y * width + x
      const z = w * a.z + u * b.z + v * c.z
      if (z < depth[i]) continue
      depth[i] = z
      cells[i] = id
      const k = w * a.shade + u * b.shade + v * c.shade
      const light = w * a.light + u * b.light + v * c.light
      pixels[4 * i] = color[0] * k + light
      pixels[4 * i + 1] = color[1] * k + light
      pixels[4 * i + 2] = color[2] * k + light
      pixels[4 * i + 3] = 255
    }
  }
}

function projection(surface, count, width, height, zoom, unit) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  const step = count === 1 ? 1 / 8 : 4
  for (let layer = 0; layer < count; layer++) {
    for (let u = 0; u <= 4; u += step) {
      for (let v = 0; v <= 4; v += step) {
        const [x, y] = surface(u, v, layer).point
        minX = Math.min(x, minX)
        maxX = Math.max(x, maxX)
        minY = Math.min(y, minY)
        maxY = Math.max(y, maxY)
      }
    }
  }
  const gutter = count === 1 ? 0 : 54 * unit
  const scale = zoom * Math.min((width * .92 - gutter) / (maxX - minX), height * .9 / (maxY - minY))
  const originX = (width + gutter - (minX + maxX) * scale) / 2
  const originY = (height - (minY + maxY) * scale) / 2
  return {
    scale,
    project(u, v, layer) {
      const { point: [x, y, z], normal, inside } = surface(u, v, layer)
      return { x: x * scale + originX, y: y * scale + originY, z, normal, inside }
    },
  }
}

function paintTile(frame, project, layer, position, id, selected, dim, flat) {
  const samples = flat ? straight : curved
  const row = Math.floor(position / 4), col = position % 4
  let previous
  for (const v of samples) {
    const line = samples.map(u => {
      const vertex = project(col + u, row + v, layer)
      const [x, y, z] = vertex.normal
      const edge = Math.min(u, 1 - u, v, 1 - v)
      const diffuse = Math.max(0, -.35 * x - .58 * y + .73 * z)
      const shine = Math.max(0, -.26 * x - .43 * y + .863 * z)
      let shade = flat ? 1 : .65 + .32 * diffuse + .07 * z - vertex.inside * .12
      let light = flat ? 0 : 83 * shine ** 24 + 32 * (1 - Math.abs(z)) ** 3
      if (edge < .013 || (selected && edge < .03)) {
        shade = .06
        light = selected ? 255 : 20
      } else if (!flat && edge < .03) {
        light += 38 * diffuse
      }
      vertex.shade = dim ? shade * .52 : shade
      vertex.light = dim ? light * .52 + frame.fade : light
      return vertex
    })
    if (previous) {
      for (let i = 1; i < line.length; i++) {
        triangle(frame, previous[i - 1], previous[i], line[i], colors[position], id)
        triangle(frame, previous[i - 1], line[i], line[i - 1], colors[position], id)
      }
    }
    previous = line
  }
  return project(col + .5, row + .5, layer)
}

function drawNumbers(ctx, labels, frame, font, unit, active, neighbors) {
  if (font < 8 * unit) return
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `bold ${font}px "Segoe UI", sans-serif`
  for (const { x, y, id, normal } of labels) {
    if (x < font / 2 || x > frame.width - font / 2 || y < font / 2 || y > frame.height - font / 2 ||
        frame.cells[Math.round(y) * frame.width + Math.round(x)] !== id) continue
    const selected = active === id
    const neighbor = neighbors.includes(id)
    if (active != null && !selected && !neighbor) continue
    if (Math.abs(normal[2]) < .16 && !selected) continue
    // Include the entire number badge in the hit area, even at a silhouette.
    frame.badges.push({ x, y, id })
    ctx.fillStyle = selected ? '#102139' : neighbor ? '#ffffffed' : '#ffffffa6'
    ctx.beginPath()
    ctx.arc(x, y, font * .88, 0, Math.PI * 2)
    ctx.fill()
    if (neighbor || selected) {
      ctx.lineWidth = 1.8 * unit
      ctx.strokeStyle = selected ? '#fff' : '#102139'
      ctx.stroke()
    }
    ctx.fillStyle = selected ? '#fff' : '#0c1a32'
    ctx.fillText(id, x, y)
  }
}

function layerTag(ctx, project, index, layer, size, unit, theme, focused) {
  const corners = [[0, 0], [0, 4], [4, 0], [4, 4]].map(([u, v]) => project(u, v, index))
  const { x, y } = corners.reduce((a, b) => a.x < b.x ? a : b)
  const dark = theme === 'dark'
  ctx.fillStyle = focused ? (dark ? '#67e8f9' : '#006f62') : (dark ? '#c0cfe2' : '#415768')
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.font = `bold ${unit * 13}px "Segoe UI", sans-serif`
  const name = mapAxes(size).layers
  ctx.fillText(`${name} ${layer.toString(2).padStart(size - 4, '0')}`, x - 17 * unit, y)
  ctx.fillRect(x - 13 * unit, y - unit / 2, 10 * unit, unit)
}

export function renderSurface(canvas, { size, view, layers, active, neighbors, theme, currentLayer, moving }, buffers = {}) {
  const unit = moving ? 1 : 2
  const width = canvas.clientWidth * unit, height = canvas.clientHeight * unit
  if (!width || !height) return () => null
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  // Reuse the same pixel, depth and picking buffers throughout a drag or animation.
  if (buffers.width !== width || buffers.height !== height) {
    buffers.width = width
    buffers.height = height
    buffers.image = ctx.createImageData(width, height)
    buffers.cells = new Int8Array(width * height)
    buffers.depth = new Float32Array(width * height)
  }
  const { image, cells, depth } = buffers
  image.data.fill(0)
  cells.fill(-1)
  depth.fill(-Infinity)
  const frame = {
    width, height, depth, cells, pixels: image.data, badges: [], fade: theme === 'light' ? 117 : 15,
  }
  const { project, scale } = projection(makeSurface(size, view), layers.length, width, height, view.zoom, unit)
  const labels = []
  layers.forEach(({ cells: ids }, layer) => {
    ids.forEach((id, position) => {
      const dim = active != null && active !== id && !neighbors.includes(id)
      const center = paintTile(frame, project, layer, position, id, active === id, dim, size > 4 || view.unwrap === 1)
      labels.push({ ...center, id })
    })
  })
  ctx.putImageData(image, 0, 0)
  const font = size === 4 ? Math.min(16 * unit, scale * .23) :
    Math.min(13 * unit, scale * Math.sin(view.pitch))
  drawNumbers(ctx, labels, frame, font, unit, active, neighbors)
  if (size > 4) {
    layers.forEach(({ layer }, index) => layerTag(ctx, project, index, layer, size, unit, theme, layer === currentLayer))
  }

  return (x, y) => {
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return null
    const badge = frame.badges.findLast(b => Math.hypot(x * width - b.x, y * height - b.y) <= font * .88)
    if (badge) return badge.id
    const id = cells[Math.floor(y * height) * width + Math.floor(x * width)]
    return id >= 0 ? id : null
  }
}
