function newStartId() {
  const random = globalThis.crypto
  if (random?.randomUUID) return random.randomUUID()
  // HTTP development hosts may only expose getRandomValues.
  if (!random?.getRandomValues) return undefined
  const bytes = random.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return Array.from(bytes, (byte, index) =>
    ([4, 6, 8, 10].includes(index) ? '-' : '') + byte.toString(16).padStart(2, '0')
  ).join('')
}

// Match the server's username comparison. A pending ID survives a dropped
// start response, even if the saved session belongs to yesterday's puzzle.
export function dailyAttempt(username) {
  const key = 'kmap.daily.' + username.trim().replace(/\s+/g, ' ').toLowerCase()

  function read() {
    if (memory.has(key)) return memory.get(key)
    try {
      return JSON.parse(window.localStorage.getItem(key)) || {}
    } catch {
      return {}
    }
  }

  function write(ids) {
    try {
      if (ids) window.localStorage.setItem(key, JSON.stringify(ids))
      else window.localStorage.removeItem(key)
      memory.delete(key)
    } catch {
      // With storage blocked, retries still work until the page is reloaded.
      memory.set(key, ids ?? {})
    }
  }

  return {
    start() {
      const { session_id, start_id } = read()
      const ids = { session_id, start_id: start_id || newStartId() }
      write(ids)
      return ids
    },
    remember(session_id) {
      write({ session_id })
    },
    finish(sessionId) {
      if (read().session_id === sessionId) write(null)
    },
  }
}

const memory = new Map()
