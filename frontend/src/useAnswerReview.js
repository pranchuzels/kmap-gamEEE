import { useMemo } from 'react'
import { solutionGroups } from './learning'
import { submittedForm, submittedGroups } from './submittedGroups'
import { useGroupInspection } from './useGroupInspection'

export function useAnswerReview(board, { pieces, answer, feedback, showSolution = true }) {
  const solution = useMemo(() => pieces ? solutionGroups(board, pieces) : [], [board, pieces])
  const submission = useMemo(() => {
    const map = { ...board, submitted_answer: answer, feedback }
    const groups = submittedGroups(map)
    if (board.reverse && board.term_indices) {
      groups.forEach((group, index) => { group.termIndex = board.term_indices[index] })
    }
    return { groups, form: submittedForm(map) }
  }, [board, answer, feedback])

  // Keep the attempt's color and pin stable while Practice hides or reveals
  // the solution. Only the visible solid groups go into the map's review.
  const review = useGroupInspection(showSolution ? solution : [])
  const attempt = useGroupInspection(submission.groups, solution.length)
  return { review, attempt: { ...attempt, form: submission.form } }
}
