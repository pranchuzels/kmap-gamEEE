import { useState } from 'react'
import { analyzeGroup } from './grouping'
import { drawingPlan } from './reverseDrawing'
import { useGroupInspection } from './useGroupInspection'

export function useGroups(board, onChange, { numbered = false } = {}) {
  const [groups, setGroups] = useState([])
  const [selected, setSelected] = useState([])
  const [chosen, setChosen] = useState(null)
  const [editing, setEditing] = useState(null)
  const plan = drawingPlan(board, groups, chosen, editing)
  const inspection = useGroupInspection(numbered
    ? groups.map(({ cells, termIndex }, i) => ({ cells, termIndex, label: `Group ${i + 1}` }))
    : groups)

  function chooseTerm(index) {
    if (pending || !plan) return
    const { groupIndex } = plan.terms[index]
    if (groupIndex === -1) {
      setChosen(index)
      inspection.pin(null)
    } else {
      inspection.pin(inspection.pinned === groupIndex ? null : groupIndex)
    }
    onChange?.()
  }

  function select(cells) {
    setSelected(cells)
    inspection.pin(null)
    onChange?.()
  }

  // Shape is the only constraint while drawing on a reverse map. Checking
  // whether these cells match the prompt is the grader's job.
  const map = board.reverse && selected.length
    ? { ...board, q_terms: Array.from({ length: 2 ** board.q_num_var }, (_, i) => i) }
    : board
  const draft = selected.length ? analyzeGroup(map, selected) : null
  const pending = selected.length > 0 || editing !== null
  const duplicate = draft?.valid && groups.some(({ cells }, i) =>
    i !== editing && cells.length === selected.length && cells.every(cell => selected.includes(cell))
  )
  function edit(index) {
    if (pending) return
    // Preserve the saved group until the replacement is validated and saved.
    setEditing(index)
    select(groups[index].cells)
  }
  function cancel() {
    setEditing(null)
    select([])
  }
  function add() {
    if (!draft?.valid || duplicate || (plan && !plan.selected)) return
    const group = plan ? { ...draft, termIndex: plan.selected.termIndex } : draft
    setGroups(editing === null ? [...groups, group] : groups.with(editing, group))
    setSelected([])
    inspection.pin(plan ? null : editing ?? groups.length)
    setChosen(null)
    setEditing(null)
    onChange?.()
  }
  function remove(index) {
    if (editing !== null || (plan && pending)) return
    if (plan) setChosen(groups[index].termIndex)
    setGroups(groups.filter((_, i) => i !== index))
    const { pinned } = inspection
    inspection.pin(plan || pinned === index ? null : pinned > index ? pinned - 1 : pinned)
    onChange?.()
  }
  function clear() {
    setGroups([])
    setChosen(null)
    cancel()
  }
  return {
    groups, selected, select, inspection, draft, duplicate, add, remove, clear,
    editing, edit, cancel, pending, numbered, plan, chooseTerm,
  }
}
