import Kmap from './Kmap'
import Icon from './Icon'
import { groupColor, groupingsFor } from '../grouping'
import { coverage } from '../learning'
import './Practice.css'

function ReversePrompt({ board, editor, disabled }) {
  const { plan, inspection, groups, chooseTerm, pending } = editor
  const selected = groups[inspection.pinned]?.termIndex ?? plan.selected?.termIndex
  // An undrawn term has no cells to inspect. Only link saved drawings,
  // never the solver's groups, to the prompt buttons.
  const prompt = {
    groups: plan.terms,
    color: groupColor,
    active: groups[inspection.active]?.termIndex ?? selected,
    buttonProps(index) {
      const { groupIndex } = plan.terms[index]
      const saved = groupIndex !== -1
      return {
        ...(saved && inspection.buttonProps(groupIndex)),
        'aria-pressed': selected === index,
        'aria-description': saved ? `Saved as group ${groupIndex + 1}` : 'Draw a group for this term',
        onClick: () => chooseTerm(index),
      }
    },
  }
  return (
    <div className="note reverse-prompt">
      <p>Select a term, then draw its group on the map.</p>
      <TermButtons form={board.q_form} inspection={prompt} label="Given expression" disabled={disabled || pending}/>
      {board.q_dont_cares.length > 0 && <p>Include any X cells that belong to the term.</p>}
    </div>
  )
}

function Selection({ editor, disabled }) {
  const { draft, selected, editing, cancel, duplicate, add } = editor
  const replacing = editing !== null
  const valid = draft?.valid && !duplicate
  const pinned = editor.inspection.pinned
  const term = editor.plan?.selected
  if (editor.plan && !editor.pending && pinned !== null) {
    const saved = editor.plan.terms[editor.groups[pinned].termIndex]
    return (
      <div className="selection">
        <span>Group {pinned + 1} for <strong className="formula" style={{ color: groupColor(saved.termIndex) }}>{saved.term}</strong></span>
        <button className="secondary compact" disabled={disabled} onClick={() => editor.edit(pinned)}>
          <Icon name="pencil" size={15}/> Edit group
        </button>
      </div>
    )
  }
  if (editor.plan && !term) {
    return <div className="selection subtle" role="status">All terms have groups. Select a term to inspect or edit its group.</div>
  }
  let message = 'Drag a rectangle or tap individual cells. Tap again to deselect.'
  if (draft) message = duplicate ? 'You already added this group.' : draft.message
  return (
    <div className="selection">
      <div aria-live="polite" className={draft && !valid ? 'warning' : 'subtle'}>
        {replacing && <span>Editing group {editing + 1} · </span>}
        {term && <><strong className="formula" style={{ color: groupColor(term.termIndex) }}>{term.term}</strong> · </>}
        {valid
          ? <>{!editor.numbered && <><strong className="formula">{draft.term}</strong> · </>}
            {selected.length} {selected.length === 1 ? 'cell' : 'cells'} selected
            {!editor.numbered && draft.eliminated.length > 0 && ` · Drop ${draft.eliminated.join(', ')}`}</>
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
  missing = [], extra = [], onToggleCell, onPaint, hintCells, prompt, children,
}) {
  const sop = board.q_form === 'min'
  const inspection = drawing ? editor.inspection : review
  const plan = drawing && editor.plan
  const canSelect = drawing && !disabled && (!plan || (plan.selected && inspection.pinned === null))
  const groupings = drawing
    ? groupingsFor(board, editor.groups).filter(([id]) => id !== editor.editing)
    : pieces ?? (review ? groupingsFor(board, review.groups) : [])
  return (
    <section className="panel board-panel" aria-label="Karnaugh map">
      <div className="board-heading">
        <h2>{board.q_num_var}-variable K-map</h2>
        <span className="badge">{sop ? 'SOP · Group 1s' : 'POS · Group 0s'}</span>
      </div>
      {prompt}
      {plan && <ReversePrompt board={board} editor={editor} disabled={disabled}/>}
      {board.reverse && !drawing && !review?.groups.length && (
        <div className="note reverse-prompt">
          <p>Given expression</p>
          <p className="formula">{board.expression}</p>
        </div>
      )}
      <div className="board-body">
        <Kmap num_var={board.q_num_var} form={board.q_form} terms={board.q_terms}
          dont_cares={board.q_dont_cares} cellValues={board.tutorial_cells}
          onToggleCell={onToggleCell} blank={drawing && board.reverse} hintCells={hintCells}
          groupings={groupings} inspection={inspection} comparison={comparison}
          lockGroups={disabled || (plan && editor.pending)}
          draftColor={plan?.selected && groupColor(plan.selected.termIndex)}
          selected={drawing ? editor.selected : []}
          onSelect={disabled ? undefined : onPaint ?? (canSelect ? editor.select : undefined)}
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
      {groups.map(({ term, label: groupLabel, groupIndex }, index) => (
        <div key={index} className="term-wrap">
          {index > 0 && form === 'min' && <span aria-hidden="true">+</span>}
          <div className="term" data-active={index === active || undefined}
            data-picked={inspection.multiple && inspection.picks.includes(index) || undefined}
            style={{ '--color': inspection.color(index) }}>
            <button type="button" className={groupLabel ? 'group-label' : 'formula'}
              {...(disabled || editing === index ? { disabled: true } : buttonProps(index))}>
              {inspection.multiple && <span className="term-number" aria-hidden="true">
                {inspection.picks.includes(index) ? <Icon name="check" size={14}/> : index + 1}
              </span>}
              {groupLabel ?? term}
              {groupIndex >= 0 && <Icon name="group" size={14}/>}
            </button>
            {remove && <button className="remove" disabled={disabled || editing !== null} onClick={() => remove(index)}
              aria-label={groupLabel ? `Remove ${groupLabel}` : `Remove group ${term}`}><Icon name="x" size={14}/></button>}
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
  const notes = editor.numbered && !board.reverse
  const count = board.q_terms.length
  const left = coverage(board, groups)
  return (
    <div className="group-list">
      <div className="row between">
        <strong>{notes ? 'Scratch groups' : 'Your groups'}</strong>
        {groups.length > 0 && (
          <button className="quiet" disabled={disabled} onClick={clear}><Icon name="reset" size={15}/> Reset groups</button>
        )}
      </div>
      {notes && <p className="subtle">{board.mode === 'optimize'
        ? 'Regroup your cells to find a minimum expression. Your map and expression are graded together.'
        : 'Draw groups to plan your answer. Only your typed expression is graded.'}</p>}
      {editor.plan && <p className="subtle" role="status">{groups.length} of {editor.plan.terms.length} terms drawn</p>}
      {groups.length === 0 && !notes &&
        <p className="subtle">Select cells on the map, then choose <b>Add group</b>. Overlapping groups are allowed.</p>}
      {groups.length > 0 && (editor.numbered
        ? <>
            <TermButtons label="Saved groups" inspection={inspection} disabled={disabled || (editor.plan && pending)} editing={editing} remove={remove}/>
            {!editor.plan && inspection.pinned !== null && !pending && (
              <button className="text-button edit-drawing" disabled={disabled} onClick={() => edit(inspection.pinned)}>
                <Icon name="pencil" size={15}/> Edit group {inspection.pinned + 1}
              </button>
            )}
          </>
        : <Terms board={board} inspection={inspection} disabled={disabled} editing={editing}
            remove={remove} edit={pending ? undefined : edit} />)}
      {!board.reverse && <div className="coverage">
        <progress value={count - left.length} max={count || 1} aria-label="Required cells covered" />
        <span>{count - left.length} of {count} covered</span>
      </div>}
      {pending && !notes && <small className="subtle">
        {editing === null ? 'Add or clear the selection before checking.' : 'Save or cancel your changes before checking.'}
      </small>}
    </div>
  )
}
