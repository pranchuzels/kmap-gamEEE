import Kmap from './Kmap'
import Icon from './Icon'
import { groupingsFor } from '../grouping'
import { coverage } from '../learning'

function Selection({ editor, disabled }) {
  const { draft, selected, editing, cancel, duplicate, add } = editor
  const replacing = editing !== null
  const valid = draft?.valid && !duplicate
  let message = 'Drag a rectangle or tap individual values. Tap again to deselect.'
  if (draft) message = duplicate ? 'You already added this group.' : draft.message
  return (
    <div className="selection">
      <div aria-live="polite" className={draft && !valid ? 'warning' : 'subtle'}>
        {replacing && <span>Editing group {editing + 1} · </span>}
        {valid
          ? <><strong className="formula">{draft.term}</strong> · {selected.length} {selected.length === 1 ? 'cell' : 'cells'}
            {draft.eliminated.length > 0 && ` · Drop ${draft.eliminated.join(', ')}`}</>
          : message}
      </div>
      <div className="actions">
        {editor.pending && <button className="quiet" disabled={disabled} onClick={cancel}>{replacing ? 'Cancel' : 'Clear'}</button>}
        <button className="primary compact" disabled={!valid || disabled} onClick={add}>
          <Icon name={replacing ? 'check' : 'plus'} size={16}/> {replacing ? 'Save group' : 'Add group'}
        </button>
      </div>
    </div>
  )
}

export default function Board({
  board, editor, drawing = false, disabled = false, pieces, review, comparison,
  missing = [], extra = [], onToggleCell, children,
}) {
  const sop = board.q_form === 'min'
  const inspection = drawing ? editor.inspection : review
  const groupings = drawing
    ? groupingsFor(board, editor.groups).filter(([id]) => id !== editor.editing)
    : pieces ?? (review ? groupingsFor(board, review.groups) : [])
  return (
    <section className="panel board-panel" aria-label="Karnaugh map">
      <div className="board-heading">
        <h2>{board.q_num_var}-variable K-map</h2>
        <span className="badge">{sop ? 'SOP · Group 1s' : 'POS · Group 0s'}</span>
      </div>
      <div className="board-body">
        <Kmap num_var={board.q_num_var} form={board.q_form} terms={board.q_terms}
          dont_cares={board.q_dont_cares} cellValues={board.tutorial_cells}
          onToggleCell={onToggleCell}
          groupings={groupings} inspection={disabled ? undefined : inspection} comparison={comparison}
          selected={drawing ? editor.selected : []}
          onSelect={drawing && !disabled ? editor.select : undefined}
          missing={missing} extra={extra} />
      </div>
      {drawing && <Selection editor={editor} disabled={disabled} />}
      {children}
    </section>
  )
}

export function TermButtons({ form, inspection, label = 'Expression terms', remove, disabled, editing }) {
  const { groups, active, buttonProps } = inspection
  return (
    <div className="term-list" role="group" aria-label={label}>
      {groups.map(({ term }, index) => (
        <div key={index} className="term-wrap">
          {index > 0 && form === 'min' && <span aria-hidden="true">+</span>}
          <div className="term" data-active={index === active || undefined}
            style={{ '--color': inspection.color(index) }}>
            <button type="button" className="formula"
              {...(disabled || editing === index ? { disabled: true } : buttonProps(index))}>
              {term}
            </button>
            {remove && <button className="remove" disabled={disabled || editing !== null} onClick={() => remove(index)}
              aria-label={`Remove group ${term}`}><Icon name="x" size={14}/></button>}
          </div>
        </div>
      ))}
    </div>
  )
}

export function Terms({ board, inspection, remove, edit, disabled = false, editing = null }) {
  const { groups, active, pinned } = inspection
  const group = groups[active]
  const fixed = group ? Object.entries(group.fixed).map(([letter, bit]) => `${letter}=${bit}`) : []
  return (
    <>
      <TermButtons form={board.q_form} inspection={inspection} remove={remove} disabled={disabled} editing={editing}/>
      <div className="explain" role="status">
        {group ? <>
          <strong>Group {active + 1} · </strong><strong className="formula">{group.term}</strong>
          {fixed.length ? ` · Fixed at ${fixed.join(', ')}.` : ' · All cells in the map.'}
          {group.eliminated.length > 0 && ` Drop ${group.eliminated.join(', ')} because both bit values occur.`}
          {fixed.length > 0 && (board.q_form === 'min'
            ? ' For SOP, complement variables fixed at 0.'
            : ' For POS, complement variables fixed at 1.')}
          {group.expansion?.length > 0 && remove && (
            <p className="warning">{group.message}</p>
          )}
          {edit && pinned === active && <div><button className="text-button" disabled={disabled} onClick={() => edit(pinned)}>
            <Icon name="pencil" size={15}/> Edit group
          </button></div>}
        </> : <span className="subtle">
          Hover over a group or term to see which variables stay fixed. Click a colored outline or term to pin it.
        </span>}
      </div>
    </>
  )
}

export function GroupList({ board, editor, disabled }) {
  const { groups, inspection, remove, clear, edit, pending, editing } = editor
  const count = board.q_terms.length
  const left = coverage(board, groups)
  return (
    <div className="group-list">
      <div className="row between">
        <strong>Your groups</strong>
        {groups.length > 0 && (
          <button className="quiet" disabled={disabled} onClick={clear}><Icon name="reset" size={15}/> Reset groups</button>
        )}
      </div>
      {groups.length
        ? <Terms board={board} inspection={inspection} disabled={disabled} editing={editing}
            remove={remove} edit={pending ? undefined : edit} />
        : <p className="subtle">Select cells on the map, then choose <b>Add group</b>. Overlapping groups are allowed.</p>}
      <div className="coverage">
        <progress value={count - left.length} max={count || 1} aria-label="Required cells covered" />
        <span>{count - left.length} of {count} covered</span>
      </div>
      {pending && <small className="subtle">
        {editing === null ? 'Add or clear the selection before checking.' : 'Save or cancel your changes before checking.'}
      </small>}
    </div>
  )
}
