// Column colors and row shades are shared by the mesh and the flat reference.
// Index by visual position, not by binary cell number.
export const tileColors = [
  '#69b5fd', '#59daca', '#ffbc65', '#ec93d7',
  '#4d90fc', '#20c8ad', '#ff905c', '#b584fc',
  '#7779ee', '#1baac3', '#f56b78', '#9b6af0',
  '#8aaffe', '#72dc9f', '#fadb68', '#ff8baa',
]

export const tau = 2 * Math.PI
const tubeRadius = 4 / tau

function smooth(t) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

export function initialView(size) {
  return {
    yaw: size === 4 ? 0.38 : 0.48,
    pitch: size === 4 ? 0.91 : size === 5 ? 0.38 : 0.235,
    zoom: 1, unwrap: 0, spacing: size === 5 ? 2.45 : 1.48,
  }
}

// Each coordinate ranges from 0 to 4. First straighten the major circle
// into a tube, then open the tube at its inner seam into a square. At the
// zero-curvature limits, use the straight line directly (no division by 0).
export function makeSurface(size, view) {
  const { unwrap, spacing } = view
  const ring = 1 - smooth(unwrap / 0.56)
  const tube = 1 - smooth((unwrap - 0.56) / 0.44)
  const large = ring > 1e-5 ? tubeRadius / ring + (1.51 - tubeRadius) * ring : 0
  const small = tube > 1e-5 ? tubeRadius / tube : 0
  // Keep the tube angled so its open end stays visible. Square up to the
  // reference map only as the second seam opens.
  const yaw = view.yaw * tube
  const pitch = view.pitch * tube
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)

  function rotate(x, y, z) {
    const depth = z * cy - x * sy
    return [x * cy + z * sy, y * cp + depth * sp, depth * cp - y * sp]
  }

  if (size > 4) {
    const mid = (2 ** (size - 4) - 1) / 2
    const normal = rotate(0, -1, 0)
    return (u, v, layerIndex) => ({
      point: rotate(u - 2, (layerIndex - mid) * spacing, v - 2), normal, inside: 0,
    })
  }

  // Center the bounding arcs while the seams open. This keeps the camera
  // near the sheet even as the theoretical bending radius tends to infinity.
  const end = Math.cos(Math.PI * ring)
  const center = large ? (large + tubeRadius + large * end + tubeRadius * Math.abs(end)) / 2 : 0
  const offset = small * (1 + Math.cos(Math.PI * tube)) / 2
  return (u, v) => {
    const a = (u - 2) * ring * tau / 4
    const b = (v - 2) * tube * tau / 4
    const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b)
    const radius = large + small * cb - offset
    const x = large ? radius * sa : u - 2
    const y = small ? small * sb : v - 2
    const z = radius * ca - center
    return {
      point: rotate(x, y, z),
      normal: rotate(sa * cb, sb, ca * cb),
      inside: Math.max(0, -cb) * ring,
    }
  }
}

// Bring the chosen tile to the near side, or look through the hole at an
// inside tile. Both faces of the ring are accessible without dragging.
export function faceCell(row, col) {
  const inner = row === 0 || row === 3
  const angle = (col - 1.5) * Math.PI / 2
  return {
    yaw: (inner ? Math.PI : 0) - angle,
    pitch: (row < 2 ? 1 : -1) * (inner ? 1.12 : 0.72),
  }
}
