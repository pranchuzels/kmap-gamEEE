import { useState } from 'react'
import { analyzeGroup } from './grouping'
import { useGroupInspection } from './useGroupInspection'

export function useGroups(board, onChange) {
  const [groups, setGroups] = useState([])
  const [selected, setSelected] = useState([])
  const inspection = useGroupInspection(groups)
  const [editing, setEditing] = useState(null)

  function select(cells) {
    setSelected(cells)
    inspection.pin(null)
    onChange?.()
  }

  const draft = selected.length ? analyzeGroup(board, selected) : null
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
    if (!draft?.valid || duplicate) return
    setGroups(editing === null ? [...groups, draft] : groups.with(editing, draft))
    setSelected([])
    inspection.pin(editing ?? groups.length)
    setEditing(null)
    onChange?.()
  }
  function remove(index) {
    if (editing !== null) return
    setGroups(groups.filter((_, i) => i !== index))
    const { pinned } = inspection
    inspection.pin(pinned === index ? null : pinned > index ? pinned - 1 : pinned)
    onChange?.()
  }
  function clear() {
    setGroups([])
    cancel()
  }
  return { groups, selected, select, inspection, draft, duplicate, add, remove, clear, editing, edit, cancel, pending }
}
