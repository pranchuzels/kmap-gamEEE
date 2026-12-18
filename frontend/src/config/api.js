// Local Vite and the campus reverse proxy both expose the same API prefix.
export function apiBase(hostname, override) {
  if (override?.trim()) return override.trim().replace(/\/+$/, '')
  return hostname.endsWith('.vercel.app')
    ? 'https://kmap-gameee-backend.vercel.app'
    : '/kmapgameee/api'
}

export function apiUrl(endpoint) {
  const base = apiBase(window.location.hostname, import.meta.env?.VITE_API_BASE_URL)
  return base + '/' + endpoint.replace(/^\/+/, '')
}

export function postJson(endpoint, payload, options) {
  return requestJson(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }, options)
}

export function getJson(endpoint, options) {
  return requestJson(endpoint, { method: 'GET' }, options)
}

async function requestJson(endpoint, init, { signal } = {}) {
  const timeout = AbortSignal.timeout(20000)
  let response
  try {
    response = await fetch(apiUrl(endpoint), {
      ...init,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted) throw new Error('The game server took too long. Please try again.')
    throw new Error('Could not reach the game server. Please try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data || typeof data !== 'object' || Array.isArray(data)) {
    const message = data?.error || data?.detail || 'The game server could not complete the request. Please try again.'
    throw Object.assign(new Error(message), { status: response.status, data })
  }
  return data
}
