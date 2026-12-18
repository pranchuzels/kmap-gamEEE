import { useEffect, useState } from 'react'
import { getJson } from '../config/api'
import { Standings } from './Results'
import Icon from './Icon'

function Scores({ endpoint, mode }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    getJson(endpoint, { signal: controller.signal })
      .then(data => {
        if (!Array.isArray(data.leaderboard)) throw new Error('Could not load the leaderboard.')
        if (!controller.signal.aborted) setRows(data.leaderboard)
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [endpoint])
  return (
    <div className="launch-scores" tabIndex={0} role="region" aria-label={`${mode} scores`}>
      {error ? <p className="error" role="alert">{error}</p>
        : rows ? <Standings mode={mode} rows={rows} countSolved/>
          : <p role="status">Loading scores…</p>}
    </div>
  )
}

export default function Leaderboard({ difficulty, reverse, close, children }) {
  const mode = difficulty ? 'Time Attack' : 'Survival'
  const endpoint = difficulty
    ? `/time-attack-leaderboard?difficulty=${difficulty}&reverse=${reverse}`
    : '/survival-leaderboard'
  return (
    <>
      <div className="row between">
        <h3>{mode} leaderboard</h3>
        <button type="button" className="quiet" autoFocus onClick={close}>
          <Icon name="back" size={15}/> Rules
        </button>
      </div>
      {children}
      {/* Switching filters discards stale rows and aborts the last request. */}
      <Scores key={endpoint} endpoint={endpoint} mode={mode}/>
    </>
  )
}
