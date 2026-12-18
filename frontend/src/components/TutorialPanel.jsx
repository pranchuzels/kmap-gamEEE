import { useEffect, useState } from 'react'
import { postJson } from '../config/api'
import { tutorialMap, tutorialTerms } from '../game'
import { coverage, solutionGroups } from '../learning'
import { checkLesson } from '../lessons'
import { useGroups } from '../useGroups'
import { useGroupInspection } from '../useGroupInspection'
import Board, { GroupList, Terms } from './Board'
import Icon from './Icon'

function sandboxMap(size, form = 'min', cells) {
  const map = tutorialMap(size, form, cells)
  const { terms, dont_cares } = tutorialTerms(map.tutorial_cells, form, size)
  return { ...map, q_terms: terms, q_dont_cares: dont_cares }
}

function useSolution(board) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    // Coalesce quick edits and ignore replies for maps that have since changed.
    const timer = setTimeout(async () => {
      try {
        const data = await postJson('/tutorial-solve', {
          num_var: board.q_num_var, form_terms: board.q_form,
          terms: board.q_terms, dont_cares: board.q_dont_cares,
        }, { signal: controller.signal })
        if (!Array.isArray(data.groupings) || !data.expression) throw new Error('Could not simplify this map.')
        if (!controller.signal.aborted) setResult({ board, ...data })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ board, error: error.message })
      }
    }, 100)
    return () => { clearTimeout(timer); controller.abort() }
  }, [board])
  return result?.board === board ? result : null
}

export default function TutorialPanel() {
  const [board, setBoard] = useState(() => sandboxMap(4))
  const [drawing, setDrawing] = useState(false)
  const [verdict, setVerdict] = useState(null)
  const editor = useGroups(board, () => setVerdict(null))
  const result = useSolution(board)
  const { q_num_var: size, q_form: form, tutorial_cells: cells } = board
  const pieces = result?.groupings ?? []
  const groups = solutionGroups(board, pieces)
  const review = useGroupInspection(groups)

  function edit(next) {
    editor.clear()
    review.pin(null)
    setDrawing(false)
    setBoard(next)
  }
  function toggleCell(position) {
    const value = cells[position]
    edit(sandboxMap(size, form, cells.with(position, value === 0 ? 1 : value === 1 ? 'x' : 0)))
  }
  function check() {
    // Constant solutions have no overlay. A full-map group drops every variable.
    const solution = groups.length ? groups.map(group => group.cells) : [cells.map((_, i) => i)]
    setVerdict(checkLesson({ board, solution }, editor.groups))
  }

  return (
    <>
      <div className="activity-head">
        <div>
          <div className="eyebrow">Sandbox</div>
          <h1>Build your own map</h1>
        </div>
        <button className="secondary" onClick={() => edit(sandboxMap(size, form))}>
          <Icon name="reset"/> Clear map
        </button>
      </div>
      <div className="workspace">
        <Board board={board} editor={editor} drawing={drawing} pieces={pieces} review={review}
          onToggleCell={drawing ? undefined : toggleCell}
          missing={drawing && verdict ? coverage(board, editor.groups) : []}>
          {!drawing && <p className="note">Tap a value to cycle through 0, 1 and X. Each edit clears your groups.</p>}
        </Board>
        <section className="panel tools stack">
          <div className="row between">
            <h2>Map settings</h2>
            <div className="segments" role="group" aria-label="Expression form">
              {['min', 'max'].map(f => <button key={f} aria-pressed={f === form}
                onClick={() => f !== form && edit(sandboxMap(size, f, cells))}>{f === 'min' ? 'SOP' : 'POS'}</button>)}
            </div>
          </div>
          <fieldset>
            <legend>Variables</legend>
            <div className="segments">
              {[2, 3, 4, 5, 6].map(n =>
                <button key={n} aria-label={`${n} Vars`} aria-pressed={n === size}
                  onClick={() => n !== size && edit(sandboxMap(n, form))}>{n}</button>)}
            </div>
            <small className="subtle">Changing size starts a blank map.</small>
          </fieldset>
          <div className="segments" role="group" aria-label="Sandbox mode">
            <button aria-pressed={!drawing} onClick={() => setDrawing(false)}><Icon name="pencil"/> Edit cells</button>
            <button aria-pressed={drawing} onClick={() => setDrawing(true)}><Icon name="group"/> Draw groups</button>
          </div>
          {result?.error ? (
            <div role="alert" className="stack tight">
              <p className="error">{result.error}</p>
              <button className="secondary" onClick={() => setBoard({ ...board })}>Retry solve</button>
            </div>
          ) : null}
          {drawing ? (
            <>
              <GroupList board={board} editor={editor}/>
              {!board.q_terms.length && <p className="note">No cells need a group. Edit the map to add a {form === 'min' ? 1 : 0}.</p>}
              {verdict && <p role="status" className={verdict.correct ? 'success' : 'note warning'}>{verdict.message}</p>}
              <button className="primary wide" onClick={check}
                disabled={!result || result.error || !editor.groups.length || editor.pending}>
                Check groups <Icon name="check"/>
              </button>
            </>
          ) : (
            <div className="stack tight" aria-live="polite">
              <h3>Minimum expression</h3>
              {!result && <span className="subtle">Solving…</span>}
              {groups.length
                ? <Terms board={board} inspection={review}/>
                : <strong className="formula">{result?.expression}</strong>}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
