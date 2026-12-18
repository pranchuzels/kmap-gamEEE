import { useState } from 'react'
import { readQuestion } from '../game'
import { useGameRequest } from '../useGame'
import { groupExpression } from '../grouping'
import { useGroups } from '../useGroups'
import { useAnswerReview } from '../useAnswerReview'
import Board, { GroupList, Terms } from './Board'
import Daily from './Daily'
import Feedback from './Feedback'
import Icon from './Icon'

const difficulty = { 1: 'Easy', 2: 'Medium', 3: 'Hard', 5: 'Progressive' }

function Practice({ game, loading, setLoading, home, drawing, setDrawing, nextMap }) {
  const [token, setToken] = useState(game.practice_token)
  const [typed, setTyped] = useState('')
  const [response, setResponse] = useState(null)
  const [error, setError] = useState('')
  const [reveal, setReveal] = useState(false)
  const request = useGameRequest(setLoading)
  const editor = useGroups(game, () => setError(''))
  const expression = groupExpression(game, editor.groups)
  const answer = drawing ? expression : typed.trim()
  const sop = game.q_form === 'min'
  const correct = response?.result === 1
  const inspecting = correct || reveal
  const mistakes = (!drawing || !inspecting) && response?.feedback
  const pieces = inspecting ? response.q_groupings : undefined
  const showAttempt = response && drawing && !inspecting
  const { review, attempt } = useAnswerReview(game, {
    pieces: response?.q_groupings, feedback: response?.feedback,
    answer: response && !drawing ? answer : null,
    showSolution: inspecting, drawnGroups: showAttempt ? editor.groups : [],
  })
  const score = response?.next_user.score ?? (token === game.practice_token ? game.score : 0)

  function submit(event) {
    event.preventDefault()
    if (!answer || loading || response || (drawing && editor.pending)) return
    setError('')
    request('/game', { type: 0, user: { practice_token: token, answer } }, data => {
      if (data.result < 0) {
        setError(data.feedback?.message || data.error)
        return
      }
      if (!data.feedback || !Array.isArray(data.q_groupings) || (!data.result && !data.retry_token)) {
        throw new Error('Could not load feedback. Please try again.')
      }
      const next = readQuestion(data.next_user, 'practice')
      if (!data.result) setToken(data.retry_token)
      setResponse({ ...data, next_user: next })
    }, setError)
  }

  function switchMode(draw) {
    if (!draw && !typed) setTyped(expression)
    setDrawing(draw)
    setError('')
  }

  function retry() {
    setResponse(null)
    setReveal(false)
    review.pin(null)
    attempt.pin(null)
  }

  return (
    <>
      <div className="activity-head">
        <div>
          <div className="eyebrow">{difficulty[game.difficulty]} practice</div>
          <h1>{sop ? 'Sum of products' : 'Product of sums'}</h1>
        </div>
        <span className="badge">Streak · {score}</span>
      </div>
      <div className="workspace">
        <Board board={game} editor={editor} drawing={drawing && !response} disabled={loading}
          pieces={pieces} review={review} comparison={attempt} missing={mistakes?.missing} extra={mistakes?.extra}/>
        <section className="panel tools stack" aria-busy={loading}>
          {response ? (
            <>
              <Feedback answer={showAttempt ? null : answer} feedback={response.feedback}
                attempt={attempt} showSolution={inspecting}/>
              {(inspecting || showAttempt) && (
                <div className="stack tight">
                  <h3>{showAttempt ? 'Your attempt' : correct ? 'Your solution' : 'One minimum solution'}</h3>
                  {review.groups.length
                    ? <Terms board={game} inspection={review}/>
                    : <p className="formula">{response.answers[0]}</p>}
                  {inspecting && response.answers.length > 1 && (
                    <details>
                      <summary>Compare minimum expressions</summary>
                      {response.answers.map(text => <p className="formula" key={text}>{text}</p>)}
                    </details>
                  )}
                </div>
              )}
              {!correct && (
                <>
                  <button className="primary wide" onClick={retry}>
                    <Icon name="reset"/> Try again
                  </button>
                  <button className="text-button" aria-expanded={reveal}
                    onClick={() => { setReveal(!reveal); review.pin(null) }}>
                    {reveal ? (drawing ? 'Show my attempt' : 'Hide solution') : 'Show solution'}
                  </button>
                </>
              )}
              <button className={correct ? 'primary wide' : 'secondary wide'} onClick={() => nextMap(response.next_user)}>
                Next map <Icon name="arrow"/>
              </button>
            </>
          ) : (
            <>
              <div className="segments" role="group" aria-label="Answer method">
                <button aria-pressed={drawing} disabled={loading} onClick={() => switchMode(true)}>
                  <Icon name="group" size={17}/> Draw groups
                </button>
                <button aria-pressed={!drawing} disabled={loading} onClick={() => switchMode(false)}>
                  <Icon name="pencil" size={17}/> Type expression
                </button>
              </div>
              {drawing && <GroupList board={game} editor={editor} disabled={loading}/>}
              <form className="stack" onSubmit={submit}>
                {!drawing && (
                  <>
                    <label className="field">
                      Boolean expression
                      <input className="formula" aria-label="Boolean expression" value={typed}
                        onChange={e => { setTyped(e.target.value); setError('') }} disabled={loading}
                        placeholder={sop ? "AB' + A'B" : "(A+B')(A'+B)"} autoComplete="off" spellCheck="false" maxLength={2048}/>
                    </label>
                    {expression && typed !== expression && <button type="button" className="text-button" disabled={loading}
                      onClick={() => { setTyped(expression); setError('') }}>Use my groups</button>}
                    <p className="subtle">
                      {sop ? 'Join products with +.' : 'Write sums in parentheses side by side.'} Use an apostrophe (′) to complement a variable.
                    </p>
                  </>
                )}
                {error && <p role="alert" className="error">{error}</p>}
                <button className="primary wide" disabled={loading || !answer || (drawing && editor.pending)}>
                  {loading ? 'Checking…' : 'Check answer'} <Icon name="check"/>
                </button>
              </form>
              <p className="subtle">Cover every {sop ? '1' : '0'} with the fewest groups, then minimize the number of literals.
                {game.q_dont_cares.length > 0 && ' Use X cells when they help.'}</p>
            </>
          )}
          <button className="quiet" disabled={loading} onClick={home}><Icon name="back" size={16}/> Back to play</button>
        </section>
      </div>
    </>
  )
}

export default function AnswerCard(props) {
  const [drawing, setDrawing] = useState(true)
  const [round, setRound] = useState(0)
  if (props.game.difficulty === 4) return <Daily {...props}/>
  function nextMap(next) {
    props.setGame(next)
    setRound(round + 1)
    window.scrollTo(0, 0)
  }
  return <Practice key={round} {...props} {...{ drawing, setDrawing, nextMap }}/>
}
