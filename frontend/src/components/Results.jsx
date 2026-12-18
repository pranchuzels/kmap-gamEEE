import { useAnswerReview } from '../useAnswerReview'
import Board, { Terms } from './Board'
import Feedback from './Feedback'
import Icon from './Icon'

export function Duration({ seconds }) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return [
    hours > 0 && `${hours}h`,
    (hours > 0 || minutes > 0) && `${minutes}m`,
    `${seconds % 60}s`,
  ].filter(Boolean).join(' ')
}

function AttackReview({ board, children }) {
  const { feedback, submitted_answer: answer } = board
  const { review, attempt } = useAnswerReview(board, { pieces: board.q_groupings, answer, feedback })
  return (
    <div className="workspace">
      <Board board={board} pieces={board.q_groupings} review={review} comparison={attempt}
        missing={feedback?.missing} extra={feedback?.extra}/>
      <div className="stack">
        <section className="panel tools stack">
          {feedback && <Feedback feedback={feedback} answer={answer} attempt={attempt}/>}
          <h2>Last map solution</h2>
          {review.groups.length
            ? <Terms board={board} inspection={review}/>
            : <p className="formula">{board.expression}</p>}
        </section>
        <section className="panel tools stack">{children}</section>
      </div>
    </div>
  )
}

export default function Results({ result, mode, home }) {
  const attack = result.is_time_attack
  const valid = !attack || result.is_valid
  const title = (
    <div>
      <div className="eyebrow">{mode} · {result.username}</div>
      <h1 aria-live="polite">{!attack ? 'Daily complete' : valid ? 'Time’s up' : 'Game over'}</h1>
      {!valid && <p className="objective error">An incorrect answer disqualified this run.</p>}
      {attack && valid && !result.questions_solved &&
        <p className="objective">Solve at least one map to qualify for the leaderboard.</p>}
    </div>
  )
  const score = (
    <div className="row">
      <span className="badge">
        {attack ? `${result.questions_solved} solved` : <Duration seconds={result.elapsed_seconds}/>}
      </span>
      <span className="badge">{result.rank ? `Rank #${result.rank}` : 'Unranked'}</span>
    </div>
  )
  const standings = (
    <>
      <h2>Leaderboard</h2>
      {result.leaderboard.length ? (
        <table aria-label={`${mode} leaderboard`}>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Player</th>
              <th scope="col">{attack ? 'Solved' : 'Time'}</th>
            </tr>
          </thead>
          <tbody>
            {result.leaderboard.map((entry, index) => (
              <tr key={index} className={entry.is_current ? 'current' : undefined}
                aria-current={entry.is_current ? 'true' : undefined}>
                <td>#{entry.rank}</td>
                <td>{entry.username}</td>
                <td>{attack ? entry.questions_solved : <Duration seconds={entry.completion_time_seconds}/>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="subtle">No qualifying scores yet.</p>}
      <button className="primary wide" onClick={home}><Icon name="back"/> Back to play</button>
    </>
  )
  if (attack && result.last_map) {
    return (
      <>
        <div className="activity-head">{title}{score}</div>
        <AttackReview board={result.last_map}>{standings}</AttackReview>
      </>
    )
  }
  return (
    <section className="panel results stack">
      {title}
      {score}
      {standings}
    </section>
  )
}
