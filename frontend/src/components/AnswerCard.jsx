import { useState } from 'react'
import { readQuestion } from '../game'
import { challengeNames } from '../challenges'
import { useGameRequest } from '../useGame'
import AnswerReview from './AnswerReview'
import Daily from './Daily'
import Icon from './Icon'
import Puzzle from './Puzzle'

const difficulty = { 1: 'Easy', 2: 'Medium', 3: 'Hard', 5: 'Progressive' }

function Practice({ game, loading, setLoading, home, nextMap }) {
  const [token, setToken] = useState(game.practice_token)
  const [response, setResponse] = useState(null)
  const [error, setError] = useState('')
  const [regenerating, setRegenerating] = useState(false)
  const request = useGameRequest(setLoading)
  const correct = response?.result === 1
  const board = game.reverse && response
    ? { ...game, q_terms: response.q_terms, term_indices: response.term_indices }
    : game
  const score = response?.next_user.score ?? (token === game.practice_token ? game.score : 0)
  const form = game.q_form === 'min' ? 'Sum of products' : 'Product of sums'
  const drill = game.mode === 'optimize' || game.mode === 'error'

  function regenerate() {
    if (loading || response) return
    setError('')
    setRegenerating(true)
    request('/regenerate-practice', { practice_token: token }, data => {
      nextMap(readQuestion(data, 'practice'))
    }, message => {
      setRegenerating(false)
      setError(message)
    })
  }

  function submit(submission) {
    if (loading || response) return
    setError('')
    request('/game', { type: 0, user: { practice_token: token, ...submission } }, data => {
      if (data.result < 0) {
        setError(data.feedback?.message || data.error)
        return
      }
      if (!data.feedback || !Array.isArray(data.q_groupings) || (!data.result && !data.retry_token) ||
          (game.reverse && (!Array.isArray(data.q_terms) || !data.submitted_answer)) ||
          (game.mode === 'error' && !data.explanation) ||
          (game.mode === 'optimize' && (!data.map_feedback || !Array.isArray(data.submitted_map_terms)))) {
        throw new Error('Could not load feedback. Please try again.')
      }
      const next = readQuestion(data.next_user, 'practice')
      if (!data.result) setToken(data.retry_token)
      setResponse({
        ...data, next_user: next, submitted_answer: data.submitted_answer ?? submission.answer,
        submitted_error_indices: submission.error_indices,
      })
    }, setError)
  }

  const back = <button className="quiet" disabled={loading} onClick={home}><Icon name="back" size={16}/> Back to play</button>
  return (
    <>
      <div className="activity-head">
        <div>
          <div className="eyebrow">
            {difficulty[game.difficulty]} practice{drill ? ` · ${form}` : game.reverse && ' · Reverse K-map'}
          </div>
          <h1>{drill ? challengeNames[game.mode] : form}</h1>
        </div>
        <div className="row practice-actions">
          <span className="badge">Streak · {score}</span>
          {!response && <button className="secondary compact" type="button" disabled={loading}
            onClick={regenerate} title="Replace this question and keep your settings and streak">
            <Icon name="refresh" size={16}/> {regenerating ? 'Generating…' : 'New question'}
          </button>}
        </div>
      </div>
      <Puzzle game={game} loading={loading} regenerating={regenerating}
        error={error} clearError={() => setError('')} onSubmit={submit}
        footer={back} review={response && (
          <AnswerReview board={board} result={response}>
            {!correct && (
              <button className="primary wide" onClick={() => setResponse(null)}>
                <Icon name="reset"/> Try again
              </button>
            )}
            <button className={correct ? 'primary wide' : 'secondary wide'} onClick={() => nextMap(response.next_user)}>
              Next map <Icon name="arrow"/>
            </button>
            {back}
          </AnswerReview>
        )}/>
    </>
  )
}

export default function AnswerCard(props) {
  const [round, setRound] = useState(0)
  if (props.game.difficulty === 4) return <Daily {...props}/>
  function nextMap(next) {
    props.setGame(next)
    setRound(round + 1)
    window.scrollTo(0, 0)
  }
  return <Practice key={round} {...props} nextMap={nextMap}/>
}
