import { useRef, useState } from 'react'
import { challengeNames } from '../challenges'
import { readSurvival, rememberSurvival, remainingSeconds } from '../game'
import { useGameClock, useGameRequest } from '../useGame'
import Icon from './Icon'
import AnswerReview from './AnswerReview'
import Puzzle from './Puzzle'
import Results, { Duration } from './Results'
import './Survival.css'

const levels = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

function SurvivalHeader({ game, seconds }) {
  return (
    <div className="activity-head survival-head">
      <div>
        <div className="eyebrow">Survival · {game.username} · {levels[game.difficulty]} · Problem {game.question_id}</div>
        <h1>{challengeNames[game.reviewing ? game.last_map.mode : game.mode]}</h1>
        {game.reviewing && <p className="objective" role="status">
          {game.previous.timed_out ? 'Time ran out.' : 'Incorrect answer.'} You lost a life. Review the solution at your own pace.
        </p>}
      </div>
      <div className="survival-stats">
        <div className="row between">
          <span className="badge lives">
            {[1, 2, 3].map(i => <span key={i} className={game.lives >= i ? 'full-heart' : undefined}><Icon name="heart" size={16}/></span>)}
            {game.lives} {game.lives === 1 ? 'life' : 'lives'}
          </span>
          <span className="badge">{game.questions_solved} solved</span>
          {game.reviewing
            ? <span className="badge"><Icon name="clock" size={16}/> Paused</span>
            : <span className={seconds <= 10 ? 'badge warning' : 'badge'} role="timer" aria-label="Time left">
              <Icon name="clock" size={16}/><Duration seconds={seconds}/>
            </span>}
        </div>
        {!game.reviewing && <div className="coverage">
          <progress aria-label="Problem time remaining" value={seconds} max={game.time_limit}/>
        </div>}
      </div>
    </div>
  )
}

function SurvivalProblem({ game, setGame, loading, setLoading, home }) {
  const draft = useRef(null)
  const [error, setError] = useState('')
  const [syncError, setSyncError] = useState('')
  const request = useGameRequest(setLoading)
  const ids = { session_id: game.session_id, question_id: game.question_id }

  function receive(data) {
    const next = readSurvival(data)
    if (next.game_over) rememberSurvival(null)
    if (next.reviewing || next.question_id !== game.question_id) window.scrollTo(0, 0)
    setError('')
    setSyncError('')
    setGame(next)
  }

  // Both submission and expiry use the same request lock and question ID.
  // Only the server advances the question and charges a life.
  function sync() {
    if (!loading) request('/resume-survival', { ...ids, ...draft.current }, receive, setSyncError)
  }

  const now = useGameClock(!game.reviewing && !syncError, current => {
    if (current >= game.deadline) sync()
  })
  const back = <button className="quiet" disabled={loading} onClick={home}>
    <Icon name="back" size={16}/> Back to play
  </button>

  if (game.reviewing) {
    function next() {
      setError('')
      request('/next-survival', ids, receive, setError)
    }
    return (
      <>
        <SurvivalHeader game={game}/>
        <AnswerReview board={game.last_map} result={game.last_map} ranked timedOut={game.previous.timed_out}>
          <p className="subtle">The next timer starts when you choose Next problem.</p>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="primary wide" disabled={loading} onClick={next}>
            {loading ? 'Loading…' : 'Next problem'} <Icon name="arrow"/>
          </button>
          {back}
        </AnswerReview>
      </>
    )
  }
  const seconds = remainingSeconds(game.deadline, now)
  function submit(submission) {
    if (Date.now() >= game.deadline) return sync()
    setError('')
    request('/check-survival', { ...ids, ...submission }, receive, setError)
  }

  return (
    <>
      <SurvivalHeader game={game} seconds={seconds}/>
      <Puzzle game={game} draftRef={draft} loading={loading} error={syncError || error} clearError={() => setError('')}
        onSubmit={submit} expired={!seconds || Boolean(syncError)} retrySync={syncError ? sync : null}
        status={game.previous?.correct && (
          <p role="status" className="success">
            Problem {game.previous.question_id} · {game.previous.message}
          </p>
        )}
        footer={back}/>
    </>
  )
}

export default function Survival(props) {
  const { game, home } = props
  if (game.game_over) return <Results result={game} mode="Survival" home={home}/>
  return <SurvivalProblem key={game.question_id} {...props}/>
}
