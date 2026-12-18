import { useState } from 'react'
import { groupColor } from './grouping'

// The map and the expression share a preview, independently of the clicked term.
export function useGroupInspection(groups, colorOffset = 0, multiple = false) {
  const [picks, setPicks] = useState([])
  const [preview, setPreview] = useState(null)
  const pinned = picks.at(-1) ?? null
  const active = preview ?? (multiple ? null : pinned)

  function pin(index) {
    setPreview(null)
    setPicks(index == null ? [] : [index])
  }

  function toggle(index) {
    setPreview(null)
    setPicks(current => current.includes(index)
      ? current.filter(i => i !== index)
      : multiple ? [...current, index] : [index])
  }

  function hoverProps(index) {
    return {
      // Clicking a shared cell can move another outline under the pointer.
      // Wait for real movement before previewing it. Ignore touch and drags.
      onPointerMove: event => {
        if (!event.buttons && event.pointerType !== 'touch' && index !== preview) setPreview(index)
      },
      onPointerLeave: () => setPreview(null),
    }
  }

  function buttonProps(index) {
    return {
      ...hoverProps(index),
      'aria-pressed': picks.includes(index),
      onFocus: event => {
        if (event.currentTarget.matches(':focus-visible')) setPreview(index)
      },
      onBlur: () => setPreview(null),
      onClick: () => toggle(index),
    }
  }

  const color = index => groupColor(groups[index]?.termIndex ?? (index + colorOffset))
  return { groups, active, pinned, picks, multiple, pin, hoverProps, buttonProps, color }
}
