import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { postJson } from './config/api'

// Keyboard, pointer and timer events can all fire before React paints a
// disabled button. Acquire the lock synchronously and release it on failure.
export function useGameRequest(setLoading) {
  const active = useRef(null)
  useEffect(() => () => active.current?.abort(), [])

  return async function request(path, payload, onSuccess, onError) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setLoading(true)
    try {
      const data = await postJson(path, payload, { signal: controller.signal })
      if (!controller.signal.aborted) onSuccess(data)
    } catch (error) {
      if (!controller.signal.aborted) onError(error.message || 'Request failed. Please try again.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }
}

export function useGameClock(running, onTick) {
  const [now, setNow] = useState(() => Date.now())
  const tick = useEffectEvent(() => {
    const current = Date.now()
    setNow(current)
    onTick?.(current)
  })
  useEffect(() => {
    if (!running) return
    const timer = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [running])
  return now
}
