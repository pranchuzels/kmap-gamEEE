import { useState } from 'react'
import { promptGroups } from '../challenges'
import { useAnswerReview } from '../useAnswerReview'
import { useGroupInspection } from '../useGroupInspection'
import Board, { TermButtons, Terms } from './Board'
import Feedback from './Feedback'
import './Puzzle.css'

function ErrorReview({ source, result, inspecting, original, toggle, timedOut }) {
  const picks = result.submitted_error_indices ??
    (Number.isInteger(result.submitted_error_index) ? [result.submitted_error_index] : [])
  const errors = result.errors ?? [{ index: result.error_index, explanation: result.explanation }]
  const extra = picks.filter(i => !errors.some(error => error.index === i))
  return (
    <div className="note drill-comparison">
      {picks.length > 0 && <>
        <strong>{timedOut ? 'Your selection at timeout' : 'Your selection'}</strong>
        <div className="error-picks">
          {picks.map(i => <span className="formula" key={i} style={{ color: source.color(i) }}>
            {i + 1} · {source.groups[i].term}
          </span>)}
        </div>
      </>}
      {inspecting && <>
        {extra.length > 0 && <p className="warning">
          {extra.length === 1 ? 'Correct group selected' : 'Correct groups selected'} by mistake · {extra.map(i => i + 1).join(', ')}
        </p>}
        {errors.map(({ index, explanation }) => (
          <p key={index}>
            {picks.length > 0 && <strong className={picks.includes(index) ? 'positive' : 'warning'}>
              {picks.includes(index) ? 'Found' : 'Missed'} · </strong>}
            {explanation}
          </p>
        ))}
        <button className="text-button" onClick={toggle}>
          {original ? 'Show corrected map' : 'Compare with original map'}
        </button>
      </>}
    </div>
  )
}

function OptimizeReview({ board, result, inspecting, original, toggle }) {
  const target = board.q_form === 'min' ? 1 : 0
  const check = result.map_feedback
  const wrong = check && (check.missing.length > 0 || check.extra.length > 0)
  function correction(indices, value) {
    return indices.length === 1 ? `Set cell ${indices[0]} to ${value}.`
      : `Set cells ${indices.join(', ')} to ${value}.`
  }
  return (
    <div className="note drill-comparison">
      <strong>Starting expression</strong>
      <p className="formula">{board.prompt_expression ?? board.expression}</p>
      {check && <strong className={wrong ? 'warning' : 'positive'}>
        {wrong ? 'Check your map' : 'Your map is correct'}
      </strong>}
      {wrong && <>
        {check.missing.length > 0 && <p>+ {correction(check.missing, target)}</p>}
        {check.extra.length > 0 && <p>− {correction(check.extra, 1 - target)}</p>}
        {inspecting && <button className="text-button" onClick={toggle}>
          {original ? 'Show corrected map' : 'Compare with my map'}
        </button>}
      </>}
    </div>
  )
}

// The original Error finder prompt and student-entered Optimize map must
// stay separate from the solution, even when the labels or cells are wrong.
export default function AnswerReview({ board, result, children, standings, ranked, timedOut }) {
  const [reveal, setReveal] = useState(false)
  const [original, setOriginal] = useState(false)
  const { feedback, submitted_answer: answer, map_feedback: mapCheck } = result
  const correct = result.result === 1
  const inspecting = ranked || correct || reveal
  const find = board.mode === 'error'
  const optimize = board.mode === 'optimize'
  const source = useGroupInspection(promptGroups(board))
  const showPrompt = find && (!inspecting || original)
  const mapWrong = Boolean(mapCheck?.missing.length || mapCheck?.extra.length)
  const showInput = optimize && mapWrong && (!inspecting || original)
  const display = showInput ? { ...board, q_terms: result.submitted_map_terms } : board
  const marks = showInput ? mapCheck : feedback
  const showSolution = inspecting && !original
  const { review, attempt } = useAnswerReview(board, {
    pieces: result.q_groupings, answer, feedback, showSolution,
  })
  const title = find ? 'Corrected groups' : standings ? 'Last map solution' :
    board.reverse ? 'Groups for the given expression' : correct ? 'Your solution' : 'One minimum solution'
  const toggle = () => setOriginal(!original)

  return (
    <div className="workspace">
      <Board board={display} pieces={showSolution ? result.q_groupings : undefined}
        review={showPrompt ? source : review} comparison={attempt}
        missing={marks?.missing} extra={marks?.extra}
        prompt={showPrompt ? (
          <div className="note given-expression">
            <strong>Original expression and groups</strong>
            <TermButtons form={board.q_form} inspection={source} label="Original expression"/>
          </div>
        ) : showInput && <p className="note">Your map</p>}/>
      <div className="stack">
        <section className="panel tools stack">
          {timedOut && !feedback && <p className="note">No answer was submitted before time ran out.</p>}
          {optimize && <OptimizeReview board={board} result={result} inspecting={inspecting} original={original} toggle={toggle}/>}
          {feedback && <Feedback answer={answer} feedback={feedback} attempt={attempt} showSolution={showSolution}
            timedOut={timedOut} mapWrong={mapWrong} comparing={original}/>}
          {find && <ErrorReview source={source} result={result} inspecting={inspecting}
            original={original} toggle={toggle} timedOut={timedOut}/>}
          {showSolution && (
            <div className="stack tight">
              <h2>{title}</h2>
              {review.groups.length
                ? <Terms board={board} inspection={review}/>
                : <p className="formula">{result.answers?.[0] ?? board.expression}</p>}
              {result.answers?.length > 1 && (
                <details>
                  <summary>Compare minimum expressions</summary>
                  {result.answers.map(text => <p className="formula" key={text}>{text}</p>)}
                </details>
              )}
            </div>
          )}
          {!ranked && !correct && (
            <button className="text-button" aria-expanded={reveal}
              onClick={() => { setReveal(!reveal); setOriginal(false); review.pin(null) }}>
              {reveal ? 'Hide solution' : 'Show solution'}
            </button>
          )}
          {children}
        </section>
        {standings && <section className="panel tools stack">{standings}</section>}
      </div>
    </div>
  )
}
