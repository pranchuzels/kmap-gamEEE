import { useState } from 'react'

// The map and the expression share a preview, independently of the clicked term.
export function useGroupInspection(groups, colorOffset = 0) {
  const [pinned, setPinned] = useState(null)
  const [preview, setPreview] = useState(null)
  const active = preview ?? pinned

  function pin(index) {
    setPreview(null)
    setPinned(index)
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
      'aria-pressed': pinned === index,
      onFocus: event => {
        if (event.currentTarget.matches(':focus-visible')) setPreview(index)
      },
      onBlur: () => setPreview(null),
      onClick: () => pin(pinned === index ? null : index),
    }
  }

  const color = index => `var(--group-${(index + colorOffset) % 8})`
  return { groups, active, pinned, pin, hoverProps, buttonProps, color }
}
