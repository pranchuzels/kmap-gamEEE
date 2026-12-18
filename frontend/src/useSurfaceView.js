import { useEffect, useRef, useState } from 'react'
import { faceCell, initialView, tau } from './mapSurface'

const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
const angle = value => value - tau * Math.round(value / tau)

export default function useSurfaceView(size) {
  const [view, setView] = useState(() => initialView(size))
  const [target, setTarget] = useState(null)
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function stop() {
    cancelAnimationFrame(frame.current)
    setTarget(null)
  }

  function change(patch) {
    stop()
    setView(old => ({ ...old, ...patch }))
  }

  function animate(to, duration) {
    stop()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setView({ ...view, ...to })
      return
    }
    setTarget(to)
    const start = performance.now()
    function tick(now) {
      const t = clamp((now - start) / duration, 0, 1)
      const eased = t * t * (3 - 2 * t)
      const next = {}
      for (const key of Object.keys(to)) {
        next[key] = t === 1 ? to[key] : view[key] + (to[key] - view[key]) * eased
      }
      setView(old => ({ ...old, ...next }))
      if (t < 1) frame.current = requestAnimationFrame(tick)
      else setTarget(null)
    }
    frame.current = requestAnimationFrame(tick)
  }

  function turnTo(row, col) {
    if (size !== 4 || view.unwrap || target?.unwrap != null) return
    const { yaw, pitch } = faceCell(row, col)
    animate({ yaw: view.yaw + angle(yaw - view.yaw), pitch }, 480)
  }

  function rotate(dx, dy) {
    if (size === 4 && view.unwrap === 1) return
    stop()
    setView(old => ({
      ...old,
      yaw: old.unwrap ? old.yaw + dx : angle(old.yaw + dx),
      pitch: size === 4 ? angle(old.pitch + dy) : clamp(old.pitch + dy, .13, 1.32),
    }))
  }

  const zoom = factor => setView(old => ({ ...old, zoom: clamp(old.zoom * factor, .6, 2.5) }))
  const wrapping = (target?.unwrap ?? view.unwrap) === 1
  function unfold() {
    const to = wrapping ? 0 : 1
    animate({ unwrap: to }, 1700 * Math.abs(to - view.unwrap) || 1)
  }

  return { view, change, zoom, rotate, turnTo, unfold, wrapping,
    reset: () => change(initialView(size)), animating: !!target }
}
