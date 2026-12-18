import { useState } from 'react'
import { dailyAttempt } from '../daily'
import { elapsedSeconds } from '../game'
import { solutionGroups } from '../learning'
import { useGameClock, useGameRequest } from '../useGame'
import { useGroupInspection } from '../useGroupInspection'
import Board, { Terms } from './Board'
import Icon from './Icon'
import Results, { Duration } from './Results'
import { RankedForm } from './TimeAttackCard'

export default function Daily({ game, setGame, loading, setLoading, home }) {
  const [answer, setAnswer] = useState('')
  const [checked, setChecked] = useState(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const request = useGameRequest(setLoading)
  const solved = checked?.result === 1
  const now = useGameClock(!solved)
  const seconds = solved ? checked.elapsed_seconds : elapsedSeconds(game.startedAt, now)
  const pieces = solved ? checked.q_groupings : []
  const review = useGroupInspection(solutionGroups(game, pieces))

  function submit() {
    if (!answer.trim()) return setError('Enter an answer.')
    setError('')
    request('/game', { type: 0, user: { session_id: game.session_id, answer } }, data => {
      if (data.result === -1 || data.result === -2) {
        setError(data.error || 'Check your variables, operators and parentheses.')
        return
      }
      if (data.result === 1 && Number.isFinite(data.elapsed_seconds) && Array.isArray(data.q_groupings)) {
        // The first successful check records the official time, even if the
        // player reviews their solution before opening the leaderboard.
        setGame({ ...game, completed: true })
        setChecked(data)
      } else if (data.result === 0) {
        setChecked({ result: 0 })
      } else {
        setError('Could not check this answer. Please try again.')
      }
    }, setError)
  }

  function finish() {
    setError('')
    request('/finish-timed', { session_id: game.session_id }, data => {
      if (!Array.isArray(data.leaderboard) || !Number.isFinite(data.elapsed_seconds)) {
        throw new Error('Could not load your result. Please try again.')
      }
      dailyAttempt(game.username).finish(game.session_id)
      setResult(data)
    }, setError)
  }

  if (result) return <Results result={result} mode="Daily challenge" home={home}/>

  return (
    <>
      <div className="activity-head">
        <div>
          <div className="eyebrow">Ranked · {game.username}</div>
          <h1>Daily challenge</h1>
        </div>
        <div className="row">
          <span className="badge" role="timer" aria-label="Elapsed time">
            <Icon name="clock" size={16}/> <Duration seconds={seconds}/> elapsed
          </span>
        </div>
      </div>
      <div className="workspace">
        <Board board={game} pieces={pieces} review={review}/>
        <section className="panel tools stack">
          {!checked ? (
            <>
              <h2>Your answer</h2>
              <RankedForm form={game.q_form} answer={answer} loading={loading} submit={submit}
                change={value => { setAnswer(value); setError('') }} error={error}/>
              <p className="note">The clock keeps running through retries. Your first correct answer sets your time.</p>
            </>
          ) : solved ? (
            <>
              <h2 className="success" aria-live="polite">Correct! Time recorded.</h2>
              <h3>Solution</h3>
              {pieces.length > 0 ? (
                <Terms board={game} inspection={review}/>
              ) : <p className="formula">{checked.answers?.[0] || answer}</p>}
              {checked.answers?.length > 1 && (
                <details>
                  <summary>All minimal expressions</summary>
                  {checked.answers.map(expression => <p className="formula" key={expression}>{expression}</p>)}
                </details>
              )}
              {error && <p className="error" role="alert">{error}</p>}
              <button className="primary wide" disabled={loading} onClick={finish}>
                {loading ? 'Loading results…' : error ? 'Retry finish' : 'Finish challenge'}
              </button>
            </>
          ) : (
            <>
              <h2 aria-live="polite">Incorrect answer</h2>
              <p className="formula">{answer}</p>
              <p className="subtle">Try this map again. The clock is still running.</p>
              <button className="primary wide" onClick={() => { setAnswer(''); setChecked(null) }}>
                Try again
              </button>
            </>
          )}
        </section>
      </div>
    </>
  )
}
