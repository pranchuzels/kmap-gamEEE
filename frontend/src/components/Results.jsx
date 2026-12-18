import AnswerReview from './AnswerReview'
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

export function Standings({ rows, mode, countSolved }) {
  if (!rows.length) return <p className="subtle">No qualifying scores yet.</p>
  return (
    <table aria-label={`${mode} leaderboard`}>
      <thead>
        <tr>
          <th scope="col">Rank</th>
          <th scope="col">Player</th>
          <th scope="col">{countSolved ? 'Solved' : 'Time'}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((entry, index) => (
          <tr key={index} className={entry.is_current ? 'current' : undefined}
            aria-current={entry.is_current ? 'true' : undefined}>
            <td>#{entry.rank}</td>
            <td>{entry.username}</td>
            <td>{countSolved ? entry.questions_solved : <Duration seconds={entry.completion_time_seconds}/>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Results({ result, mode, home }) {
  const attack = result.is_time_attack
  const survival = result.is_survival
  const countSolved = attack || survival
  const valid = !attack || result.is_valid
  const title = (
    <div>
      <div className="eyebrow">{mode} · {result.username}</div>
      <h1 aria-live="polite">{survival ? 'Out of lives' : !attack ? 'Daily complete' : valid ? 'Time’s up' : 'Game over'}</h1>
      {survival && <p className="objective">{result.previous?.timed_out ? 'Time ran out on the last problem.' : 'The last answer cost your final life.'}</p>}
      {!valid && <p className="objective error">An incorrect answer disqualified this run.</p>}
      {attack && valid && !result.questions_solved &&
        <p className="objective">Solve at least one map to qualify for the leaderboard.</p>}
    </div>
  )
  const score = (
    <div className="row">
      <span className="badge">
        {countSolved ? `${result.questions_solved} solved` : <Duration seconds={result.elapsed_seconds}/>}
      </span>
      <span className="badge">{result.rank ? `Rank #${result.rank}` : 'Unranked'}</span>
    </div>
  )
  const standings = (
    <>
      <h2>{survival ? 'Survival leaderboard' : 'Leaderboard'}</h2>
      <Standings rows={result.leaderboard} mode={mode} countSolved={countSolved}/>
      <button className="primary wide" onClick={home}><Icon name="back"/> Back to play</button>
    </>
  )
  if (countSolved && result.last_map) {
    return (
      <>
        <div className="activity-head">{title}{score}</div>
        <AnswerReview board={result.last_map} result={result.last_map} standings={standings}
          ranked timedOut={result.previous?.timed_out}/>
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
