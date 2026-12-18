import { useState } from 'react'
import { emptyMap, paintMap } from '../challenges'
import { nextHint, describeHint } from '../hints'
import Board, { TermButtons } from './Board'
import HintSteps from './HintSteps'
import Icon from './Icon'

// Select a term for reference. Its cells stay hidden unless the student
// explicitly asks for a hint in unranked play.
export function StartingExpression({ board, source, disabled, editing }) {
  return (
    <div className="note given-expression">
      <strong>Starting expression</strong>
      <TermButtons form={board.q_form} label="Given expression" inspection={source} disabled={disabled}/>
      <small>Click a term to keep it highlighted while you {editing ? 'fill in the map' : 'regroup the cells'}.</small>
    </div>
  )
}

export default function MapBuilder({ board, source, change, proceed, disabled, status, children }) {
  const { q_form: form, q_num_var: size, tutorial_cells: cells, q_dont_cares: xs } = board
  const target = form === 'min' ? 1 : 0
  const [brush, setBrush] = useState(target)
  const [progress, setProgress] = useState(null)
  const reverse = { ...board, reverse: true }
  const hint = progress?.group && progress.group.termIndex !== source.pinned ? null : progress
  const hints = {
    reverse: true, step: hint?.step, description: hint && describeHint(reverse, hint),
    reset: () => setProgress(null),
    advance() {
      const next = nextHint(reverse, [], '', hint, source.pinned)
      if (next.group) source.pin(next.group.termIndex)
      setProgress(next)
    },
  }
  const total = cells.length - xs.length
  const remaining = cells.filter(value => value === '').length
  return (
    <div className="workspace">
      <Board board={board} disabled={disabled} hintCells={hints.description?.cells}
        onPaint={selected => change(paintMap(cells, size, selected, brush))}
        prompt={<StartingExpression board={board} source={source} editing disabled={disabled}/>}>
        <div className="row between paint-tools">
          <div role="group" className="segments" aria-label="Cell value">
            {[1, 0].map(value => (
              <button key={value} aria-pressed={brush === value} disabled={disabled} onClick={() => setBrush(value)}>
                <Icon name="pencil" size={15}/> {value}
              </button>
            ))}
          </div>
          <button className="secondary compact" disabled={disabled || !remaining}
            onClick={() => change(cells.map(value => value === '' ? 1 - target : value))}>
            Fill blanks with {1 - target}
          </button>
        </div>
      </Board>
      <section className="panel tools stack">
        {status}
        <div className="stack tight">
          <div className="eyebrow">Step 1 of 2</div>
          <h2>Fill in the map</h2>
          <p>{target ? 'Mark a 1 wherever any product is 1. The other cells are 0.'
            : 'Mark a 0 wherever any sum is 0. The other cells are 1.'}
            {xs.length > 0 && ' Leave the given X cells unchanged.'}</p>
          <p className="subtle">Choose 1 or 0, then tap or drag across cells. Tap with the same value again to erase it.</p>
        </div>
        <div className="coverage">
          <progress aria-label="Map filled" value={total - remaining} max={total}/>
          <span role="status">{total - remaining} of {total} filled</span>
          <button className="quiet" disabled={disabled || remaining === total} onClick={() => change(emptyMap(board))}>
            <Icon name="reset" size={15}/> Clear map
          </button>
        </div>
        {!board.is_survival && <HintSteps hints={hints} disabled={disabled}/>}
        <button className="primary wide" disabled={disabled || Boolean(remaining)} onClick={proceed}>
          Continue to grouping <Icon name="arrow"/>
        </button>
        <p className="subtle">You can edit the map again before submitting. Your map and expression are graded together.</p>
        {children}
      </section>
    </div>
  )
}
