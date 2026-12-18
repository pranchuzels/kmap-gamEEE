import { useEffect, useState } from 'react'
import { emptyMap, promptGroups, studentBoard, submissionFor } from '../challenges'
import { useHintedGroups } from '../useHintedGroups'
import { useGroupInspection } from '../useGroupInspection'
import Board, { GroupList, TermButtons } from './Board'
import HintSteps from './HintSteps'
import MapBuilder, { StartingExpression } from './MapBuilder'
import Icon from './Icon'
import './Puzzle.css'

function ErrorPrompt({ board, inspection, disabled }) {
  return (
    <div className="note given-expression">
      <strong>Find all faulty groups</strong>
      <TermButtons label="Given expression" form={board.q_form} inspection={inspection} disabled={disabled}/>
      <small>Choose terms or their matching outlines. Click again to deselect.</small>
    </div>
  )
}

function ErrorSelection({ inspection, sop, disabled }) {
  const { picks, groups, color, buttonProps } = inspection
  return (
    <>
      <h2>Which groups are wrong?</h2>
      <p>One or more groups have a wrong label or outline. Compare each {sop ? 'product' : 'sum'} with its outline and the {sop ? '1s' : '0s'} on the map. Select every error.</p>
      <div className="note error-selection">
        <span role="status">{picks.length ? `${picks.length} selected` : 'Select at least one group.'}</span>
        <div className="error-picks">
          {picks.map(i => <button key={i} className="formula" disabled={disabled} {...buttonProps(i)}
            aria-label={`Remove group ${i + 1} from selection`} style={{ color: color(i) }}>
            {i + 1} · {groups[i].term} <Icon name="x" size={14}/>
          </button>)}
        </div>
      </div>
    </>
  )
}

function TypedAnswer({ sop, typed, change, disabled, ranked }) {
  const block = ranked ? event => event.preventDefault() : undefined
  return (
    <>
      <label className="field">
        Boolean expression
        <input className="formula" aria-label="Boolean expression" value={typed}
          onChange={e => change(e.target.value)} disabled={disabled}
          placeholder={`Enter a minimal ${sop ? 'SOP' : 'POS'} expression`}
          onPaste={block} onCopy={block} onCut={block}
          autoComplete="off" spellCheck="false" maxLength={2048}/>
      </label>
      <p className="subtle">
        {sop ? 'Join products with +.' : 'Write sums in parentheses side by side.'} Use an apostrophe (′) to complement a variable.
      </p>
    </>
  )
}

// Keep the student’s scratch work and text mounted while reviewing a Practice
// answer. A new map gets a new key. Survival uses the same workspace without hints.
export default function Puzzle({
  game, loading, regenerating, error, clearError, onSubmit, review, status, footer, expired, retrySync, draftRef,
}) {
  const optimize = game.mode === 'optimize'
  const find = game.mode === 'error'
  const [typed, setTyped] = useState('')
  const [cells, setCells] = useState(() => optimize ? emptyMap(game) : null)
  const [building, setBuilding] = useState(optimize)
  const board = optimize ? studentBoard(game, cells) : game
  const { editor, hints, updateWork } = useHintedGroups(board, clearError, { typed, numbered: true })
  const inspection = useGroupInspection(promptGroups(game), optimize ? 4 : 0, find)
  // Focus the hinted pair without counting it as an answer. Hovering another
  // term still previews that group until the pointer leaves.
  const source = find ? { ...inspection, active: inspection.active ?? hints.description?.groupIndex } : inspection
  const sop = game.q_form === 'min'
  const ranked = game.is_survival
  const disabled = loading || expired
  const submission = submissionFor(board, typed, editor, source.picks)
  // If the timer expires, send the current draft with the expiry notice.
  // The server can explain that work, but never award it a point.
  useEffect(() => {
    if (draftRef) draftRef.current = submission
  }, [draftRef, submission])

  if (review) return review
  const failure = <>
    {error && <p role="alert" className="error">{error}</p>}
    {retrySync && <button type="button" className="primary wide" onClick={retrySync} disabled={loading}>Reconnect</button>}
  </>
  if (building) {
    function change(next) {
      if (!next.some((value, i) => value !== cells[i])) return
      editor.clear()
      hints.reset()
      setCells(next)
    }
    return (
      <MapBuilder board={board} source={source} disabled={disabled} status={status}
        change={change} proceed={() => setBuilding(false)}>
        {failure}
        {footer}
      </MapBuilder>
    )
  }
  const label = ranked ? (find ? 'Submit selection' : game.reverse ? 'Submit groups' : 'Submit answer')
    : find ? 'Check selection' : 'Check answer'
  const prompt = find ? <ErrorPrompt board={board} inspection={source} disabled={disabled}/> :
    optimize && <StartingExpression board={board} source={source} disabled={disabled}/>
  return (
    <div className="workspace">
      <Board board={board} editor={editor} drawing={!find} disabled={disabled} prompt={prompt}
        review={find ? source : undefined} hintCells={hints.description?.cells}/>
      <section className="panel tools stack" aria-busy={loading}>
        {status}
        {optimize && (
          <div className="row between">
            <div className="eyebrow">Step 2 of 2 · Minimize</div>
            <button className="secondary compact" disabled={disabled} onClick={() => setBuilding(true)}>
              <Icon name="pencil" size={15}/> Edit cells
            </button>
          </div>
        )}
        {find
          ? <ErrorSelection inspection={source} sop={sop} disabled={disabled}/>
          : <GroupList board={board} editor={editor} disabled={disabled}/>}
        {!ranked && <HintSteps hints={hints} disabled={disabled}/>}
        <form className="stack tight" onSubmit={event => {
          event.preventDefault()
          if (submission && !disabled) onSubmit(submission)
        }} onKeyDown={event => {
          if (event.key === 'Enter' && event.repeat) event.preventDefault()
        }}>
          {!find && !game.reverse && (
            <TypedAnswer sop={sop} typed={typed} disabled={disabled} ranked={ranked}
              change={value => { setTyped(value); updateWork() }}/>
          )}
          {failure}
          {!retrySync && <button className="primary wide" disabled={disabled || !submission}>
            {loading && !regenerating ? 'Checking…' : expired ? 'Time’s up…' : label} <Icon name="check"/>
          </button>}
        </form>
        {!find && !game.reverse && !ranked && (
          <p className="subtle">Cover every {sop ? '1' : '0'} with the fewest groups, then minimize the number of literals.
            {game.q_dont_cares.length > 0 && ' Use X cells when they help.'}</p>
        )}
        {footer}
      </section>
    </div>
  )
}
