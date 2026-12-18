import { useState } from 'react'
import { dailyAttempt } from '../daily'
import { pendingAttack, readAttack, readQuestion, rememberAttack } from '../game'
import { useGameRequest } from '../useGame'
import { useGroupInspection } from '../useGroupInspection'
import { firstIncomplete } from '../learning'
import { lessons } from '../lessons'
import { analyzeGroup, groupingsFor } from '../grouping'
import Kmap from './Kmap'
import Icon from './Icon'

const difficulties = [
  ['easy', 'Easy', '2–3 variables', 1],
  ['medium', 'Medium', '4–5 variables', 3],
  ['hard', 'Hard', '5–6 variables', 5],
  ['progressive', 'Progressive', 'Adaptive difficulty'],
]
const modes = [['practice', 'Practice', 'pencil'], ['attack', 'Time Attack', 'clock'], ['daily', 'Daily', 'calendar']]

// Display the example with the same Gray order, terms and outlines as the lessons.
const exampleCells = [[0, 1, 4, 5], [12, 13, 14, 15], [10, 14], [1, 3]]
const example = { q_num_var: 4, q_form: 'min', q_terms: [...new Set(exampleCells.flat())] }
const groups = exampleCells.map(cells => analyzeGroup(example, cells))
const outlines = groupingsFor(example, groups)
const explanations = [
  'In the top-left square, A and C stay at 0.',
  'Across the third row, C and D stay at 1.',
  'In the right pair, A and C stay at 1 and B stays at 0.',
  'In the top pair, B stays at 1 while C and D stay at 0.',
]

function LearningPanel({ done, navigate, loading }) {
  const index = firstIncomplete(done, lessons.length)
  const inspection = useGroupInspection(groups)
  const { active, buttonProps } = inspection
  const isDone = done.size === lessons.length
  const lessonAction = isDone ? 'Review' : done.size ? 'Continue' : 'Start'

  return (
    <section className="panel preview" aria-label="Learn and explore">
      <div className="preview-demo">
        <Kmap num_var={example.q_num_var} form={example.q_form} terms={example.q_terms}
          groupings={outlines} inspection={inspection}/>
        <div className="row preview-expression formula">
          <span>F =</span>
          {groups.map(({ term }, i) => <span key={term} className="row">
            {i > 0 && '+'}
            <button {...buttonProps(i)} data-active={i === active || undefined}
              style={{ '--color': `var(--group-${i})` }}>{term}</button>
          </span>)}
        </div>
        <p className="subtle" aria-live="polite">
          {explanations[active] ?? 'Hover to preview a group or term. Click to pin it.'}
        </p>
      </div>
      <div className="learning-links">
        <button className="learning-link" disabled={loading} onClick={() => navigate('learn')}
          aria-label={`${lessonAction} guided lessons`} aria-describedby="lesson-description lesson-progress"
          title={isDone ? 'Review all lessons' : `${lessonAction} lesson ${index + 1} · ${lessons[index].title}`}>
          <Icon name="book" size={21}/>
          <span>
            <span className="learning-title">Guided lessons
              <small id="lesson-progress">{done.size}/{lessons.length} complete</small>
            </span>
            <span id="lesson-description">Learn to group cells step by step with hints and worked examples.</span>
          </span>
          <Icon name="arrow"/>
        </button>
        <button className="learning-link" disabled={loading} onClick={() => navigate('sandbox')}
          aria-label="Open sandbox" aria-describedby="sandbox-description">
          <Icon name="grid" size={21}/>
          <span>
            <span className="learning-title">Sandbox</span>
            <span id="sandbox-description">Build your own map, try different groups and compare with the solver.</span>
          </span>
          <Icon name="arrow"/>
        </button>
      </div>
    </section>
  )
}

export default function Register({ options, setOptions, loading, setLoading, setGame, navigate, done }) {
  const { name, mode, difficulty, allowX } = options
  const [error, setError] = useState('')
  const [unfinished, setUnfinished] = useState(pendingAttack)
  const request = useGameRequest(setLoading)
  const attack = mode === 'attack'
  const daily = mode === 'daily'
  const ranked = attack || daily
  const username = name.trim()
  const canStart = !loading && (!ranked || username.length > 0)

  function update(values) {
    setOptions({ ...options, ...values })
    setError('')
  }

  function resumeAttack() {
    setError('')
    request('/finish-time-attack', { session_id: unfinished }, data => {
      const next = readAttack(data)
      if (next.game_over) rememberAttack(null)
      update({ name: next.username, mode: 'attack', difficulty: difficulties[next.difficulty - 1][0] })
      setGame(next)
    }, setError)
  }

  function start(event) {
    event.preventDefault()
    if (!canStart) return
    setError('')
    let payload
    if (attack) {
      payload = { username, difficulty: difficulties.findIndex(([key]) => key === difficulty) + 1 }
    } else if (daily) {
      payload = { username, difficulty: 'timed', ...dailyAttempt(username).start() }
    } else {
      payload = { difficulty, allow_dont_cares: allowX }
    }
    request(attack ? '/start-time-attack' : '/user', payload, data => {
      const next = readQuestion(data, daily ? 'timed' : mode)
      if (daily) dailyAttempt(username).remember(next.session_id)
      if (attack) rememberAttack(next.session_id)
      setGame(next)
    }, setError)
  }

  return (
    <div className="launch">
      <form onSubmit={start} className="panel launcher" aria-busy={loading}
        data-mode={mode} data-difficulty={difficulty}>
        <h1>Start a game</h1>
        <p className="subtle">Simplify a Karnaugh map by grouping cells or writing an expression.</p>
        {unfinished && (
          <div className="row between note">
            <button type="button" className="text-button" disabled={loading} onClick={resumeAttack}>Resume Time Attack or view result</button>
            <button type="button" className="quiet" disabled={loading}
              onClick={() => { rememberAttack(null); setUnfinished(null) }}>Dismiss</button>
          </div>
        )}
        <fieldset disabled={loading} className="launch-options">
          <div className="segments" role="group" aria-label="Game mode">
            {modes.map(([key, label, icon]) => (
              <button type="button" key={key} aria-pressed={mode === key} onClick={() => update({
                mode: key, difficulty: key === 'attack' && difficulty === 'progressive' ? 'medium' : difficulty,
              })}><Icon name={icon} size={16}/>{label}</button>
            ))}
          </div>
          {ranked && (
            <label className="field">
              Username
              <span className="input-icon">
                <Icon name="person"/>
                <input value={name} placeholder="Enter your username" autoComplete="username" maxLength={20}
                  onChange={event => update({ name: event.target.value })} required/>
              </span>
            </label>
          )}
          <div className="mode-settings">
            {['practice', 'attack'].map(key => (
              <div key={key} className="mode-content" inert={mode !== key}>
                <fieldset>
                  <legend>Difficulty</legend>
                  <div className={key === 'attack' ? 'options attack-options' : 'options'}>
                    {difficulties.filter(([, , , minutes]) => key === 'practice' || minutes).map(([id, label, detail, minutes]) =>
                      <button type="button" className="option" key={id} aria-pressed={id === difficulty}
                        onClick={() => update({ difficulty: id })}>
                        <span>
                          <b>{label}</b>
                          {key === 'attack' && <small>{minutes} min</small>}
                          <small>{detail}</small>
                        </span>
                        <i aria-hidden="true">{id === difficulty && <Icon name="check" size={13}/>}</i>
                      </button>
                    )}
                  </div>
                </fieldset>
                {key === 'attack' ? (
                  <p className="note">Solve as many maps as you can before time runs out. One wrong answer disqualifies your run.</p>
                ) : (
                  <label className="row between switch-row">
                    <span>Include don’t-cares <span className="x-key">X</span></span>
                    <input type="checkbox" role="switch" aria-label="Include don't cares" checked={allowX}
                      onChange={event => update({ allowX: event.target.checked })}/>
                  </label>
                )}
              </div>
            ))}
            <div className="daily-note note stack tight" inert={!daily}>
              <h3 className="row"><Icon name="calendar" size={21}/> Daily timed challenge</h3>
              <p>Everyone gets the same map. Your clock runs through retries. Your first correct answer sets your time for the day.</p>
              <small>New puzzle at midnight UTC.</small>
            </div>
          </div>
          {!ranked && (
            <p className="note practice-note">Practice at your own pace. Get feedback and retry the same map.</p>
          )}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary wide" disabled={!canStart}>
          {loading ? 'Creating map…' : attack ? 'Start Time Attack' : daily ? 'Start daily challenge' : 'Start practice'}
          <Icon name="arrow"/>
        </button>
      </form>
      <LearningPanel done={done} navigate={navigate} loading={loading} />
    </div>
  )
}
