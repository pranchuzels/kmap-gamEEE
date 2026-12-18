import { useState } from 'react'
import { readAttack, rememberAttack, remainingSeconds } from '../game'
import { useGameClock, useGameRequest } from '../useGame'
import { useGroups } from '../useGroups'
import { reverseSubmission } from '../reverseDrawing'
import Board, { GroupList } from './Board'
import Icon from './Icon'
import Results, { Duration } from './Results'

const difficulty = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }
const blockClipboard = event => event.preventDefault()

export function RankedForm({
  form, answer, change, submit, loading, error, expired = false, finishError = '',
}) {
  return (
    <form className="stack" aria-busy={loading}
      onSubmit={event => {
        event.preventDefault()
        if (!loading) submit()
      }}
      onKeyDown={event => {
        if (event.key === 'Enter' && event.repeat) event.preventDefault()
      }}>
      <label className="field">
        {form === 'min' ? 'Minimal SOP expression' : 'Minimal POS expression'}
        <input className="formula" aria-label="Boolean expression" value={answer}
          onChange={event => change(event.target.value)} maxLength={2048}
          autoComplete="off" spellCheck={false} autoCapitalize="characters"
          placeholder={form === 'min' ? "e.g., AB + A'B'" : "e.g., (A+B)(A'+B')"}
          onPaste={blockClipboard} onCopy={blockClipboard} onCut={blockClipboard}
          readOnly={loading} disabled={expired}/>
      </label>
      {(finishError || error) && <p role="alert" className="error">{finishError || error}</p>}
      <button type="submit" className="primary wide" disabled={loading || (expired && !finishError)}>
        {loading ? 'Please wait…' : finishError ? 'Retry finish' : expired ? 'Finishing…' : 'Submit answer'}
      </button>
    </form>
  )
}

export default function TimeAttackCard({ game, setGame, loading, setLoading, home }) {
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [finishError, setFinishError] = useState('')
  const request = useGameRequest(setLoading)
  const editor = useGroups(game, () => setError(''), { numbered: true })

  function receive(data) {
    const next = readAttack(data, game)
    if (next.game_over) {
      rememberAttack(null)
      window.scrollTo(0, 0)
    }
    // A duplicate check or an early timeout can also return an active question.
    if (next.question_id !== game.question_id) {
      setAnswer('')
      editor.clear()
    }
    setGame(next)
    setError('')
    setFinishError('')
  }

  function finish() {
    if (game.game_over || loading) return
    request('/finish-time-attack', { session_id: game.session_id }, receive, setFinishError)
  }

  // Let the last in-flight answer settle before finishing. After a failed
  // finish, wait for an explicit retry to avoid repeated requests.
  const now = useGameClock(!game.game_over && !finishError, current => {
    if (current >= game.deadline && !loading) finish()
  })
  const mode = game.reverse ? 'Reverse Time Attack' : 'Time Attack'
  if (game.game_over) return <Results result={game} mode={`${mode} · ${difficulty[game.difficulty]}`} home={home}/>

  const seconds = remainingSeconds(game.deadline, now)
  const expired = seconds === 0 || Boolean(finishError)
  const ready = editor.groups.length > 0 && !editor.pending

  function submit() {
    if (expired || Date.now() >= game.deadline) return finish()
    if (game.reverse ? !ready : !answer.trim()) return setError(game.reverse ? 'Finish drawing your groups.' : 'Enter an answer.')
    setError('')
    request('/check-time-attack', {
      session_id: game.session_id,
      question_id: game.question_id,
      ...(game.reverse ? reverseSubmission(editor.groups) : { answer }),
    }, receive, setError)
  }

  return (
    <>
      <div className="activity-head">
        <div>
          <div className="eyebrow">Ranked · {difficulty[game.difficulty]} · {game.username}</div>
          <h1>{mode}</h1>
        </div>
        <div className="row">
          <span className="badge">{game.questions_solved} solved</span>
          <span className={seconds <= 10 ? 'badge warning' : 'badge'} role="timer" aria-label="Time remaining">
            <Icon name="clock" size={16}/> <Duration seconds={seconds}/> left
          </span>
        </div>
      </div>
      <div className="workspace">
        <Board board={game} editor={editor} drawing={game.reverse} disabled={loading || expired}/>
        <section className="panel tools stack">
          <h2>Question {game.question_id}</h2>
          {game.result === 1 && !answer && !editor.pending && !editor.groups.length && !error && !expired &&
            <p key={game.question_id} className="success" role="status">Correct! Here’s the next map.</p>}
          {game.reverse ? (
            <>
              <GroupList board={game} editor={editor} disabled={loading || expired}/>
              {(finishError || error) && <p role="alert" className="error">{finishError || error}</p>}
              <button className="primary wide" onClick={submit} disabled={loading || (!finishError && (expired || !ready))}>
                {loading ? 'Please wait…' : finishError ? 'Retry finish' : expired ? 'Finishing…' : 'Submit groups'}
              </button>
            </>
          ) : (
            <RankedForm form={game.q_form} answer={answer} loading={loading} submit={submit}
              change={value => { setAnswer(value); setError('') }}
              error={error} expired={expired} finishError={finishError}/>
          )}
          <p className="note">One wrong answer ends the run and disqualifies it from the leaderboard.</p>
        </section>
      </div>
    </>
  )
}
