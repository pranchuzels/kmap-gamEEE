import { useState } from 'react'
import { describeHint, nextHint, nextLessonHint } from './hints'
import { useGroups } from './useGroups'

export function useHintedGroups(board, onChange, { typed = '', numbered = false, lesson } = {}) {
  const [progress, setHint] = useState(null)
  function updateWork() {
    if (progress?.step === 0) setHint(null)
    onChange()
  }

  const editor = useGroups(board, updateWork, { numbered: board.reverse || numbered })
  const termIndex = editor.groups[editor.inspection.pinned]?.termIndex ?? editor.plan?.selected?.termIndex
  const hint = board.reverse && progress?.group && progress.group.termIndex !== termIndex ? null : progress
  function advance() {
    const next = lesson
      ? nextLessonHint(lesson, editor.groups, hint, termIndex)
      : nextHint(board, editor.groups, typed, hint, termIndex)
    if (board.reverse && next.group && next.group.termIndex !== termIndex) {
      editor.chooseTerm(next.group.termIndex)
    }
    setHint(next)
  }

  const hints = {
    step: hint?.step, description: hint && describeHint(board, hint),
    reverse: board.reverse, pending: editor.pending, advance, reset: () => setHint(null),
  }
  return { editor, hints, updateWork }
}
