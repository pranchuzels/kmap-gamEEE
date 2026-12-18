import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { renderSurface } from '../renderSurface'

const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y)

export default function SurfaceCanvas({ controls, onHover, onPick, ...scene }) {
  const canvas = useRef(null)
  const buffers = useRef({})
  const hit = useRef(null)
  const pointers = useRef(new Map())
  const dragged = useRef(false)
  const [dragging, setDragging] = useState(false)
  const { view, zoom, rotate, reset, animating } = controls
  const flat = scene.size === 4 && view.unwrap === 1

  const draw = useEffectEvent(() => {
    hit.current = renderSurface(canvas.current, { ...scene, view, moving: dragging || animating }, buffers.current)
  })
  useLayoutEffect(() => { draw() })
  useLayoutEffect(() => {
    const node = canvas.current
    let width = node.clientWidth, height = node.clientHeight
    const observer = new ResizeObserver(() => {
      if (width === node.clientWidth && height === node.clientHeight) return
      width = node.clientWidth
      height = node.clientHeight
      draw()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const zoomWheel = useEffectEvent(delta => zoom(Math.exp(-Math.max(-180, Math.min(180, delta)) * .0018)))
  useEffect(() => {
    const node = canvas.current
    function wheel(event) {
      event.preventDefault()
      zoomWheel(event.deltaY)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [])

  function cellAt(event) {
    const rect = canvas.current.getBoundingClientRect()
    return hit.current((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  }

  function down(event) {
    if (event.button !== 0) return
    canvas.current.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    dragged.current = pointers.current.size > 1
    onHover(null)
  }

  function move(event) {
    const points = pointers.current
    const last = points.get(event.pointerId)
    if (!last) {
      if (!points.size && event.pointerType !== 'touch' && !animating) onHover(cellAt(event))
      return
    }
    const x = event.clientX, y = event.clientY
    const dx = x - last.x, dy = y - last.y
    if (!dragged.current && Math.hypot(dx, dy) < 4) return
    dragged.current = true
    setDragging(true)
    const before = points.size === 2 ? distance([...points.values()]) : 0
    points.set(event.pointerId, { x, y })
    if (before > 0) zoom(distance([...points.values()]) / before)
    else if (points.size === 1) rotate(dx * .011, dy * .011)
  }

  function up(event) {
    if (!pointers.current.delete(event.pointerId)) return
    if (!pointers.current.size) setDragging(false)
    if (event.type === 'pointerup' && !dragged.current) onPick(cellAt(event))
  }

  function keyDown(event) {
    const step = Math.PI / 12
    const action = {
      ArrowRight: () => rotate(step, 0), ArrowLeft: () => rotate(-step, 0),
      ArrowDown: () => rotate(0, step), ArrowUp: () => rotate(0, -step),
      '+': () => zoom(1.2), '=': () => zoom(1.2), '-': () => zoom(1 / 1.2), Home: reset,
    }[event.key]
    if (action) {
      event.preventDefault()
      action()
    }
  }

  return (
    <canvas ref={canvas} tabIndex={0} className="surface-model" data-flat={flat}
      role="img" aria-label={scene.size === 4 ? 'Four-variable K-map surface' : 'Stacked K-map layers'}
      aria-description="Use the arrow keys to rotate, plus and minus to zoom, and Home to reset. Select cells on the flat map."
      onKeyDown={keyDown} onPointerDown={down} onPointerMove={move}
      onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      onPointerLeave={() => onHover(null)}/>
  )
}
