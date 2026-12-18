import { TermButtons } from './Board'

const headings = {
  correct: 'Correct!',
  nonminimal: 'Equivalent, but can be shorter',
  wrong_values: 'Check the highlighted cells',
  different_groups: 'Check the groups for each term',
  wrong_group: 'Check your selection',
  syntax: 'Check your expression',
  wrong_form: 'Check the expression form',
}

function cost({ groups, literals }) {
  return `${groups} group${groups === 1 ? '' : 's'}, ${literals} literal${literals === 1 ? '' : 's'}`
}

function SubmittedTerms({ inspection, extraCells, showSolution, comparing }) {
  const { groups, active, form } = inspection
  const group = groups[active]
  const action = comparing ? 'Show corrected map' : 'Show solution'
  let description = showSolution
    ? 'Hover to preview a dashed group. Click to pin it alongside the solid solution.'
    : `Hover to preview a dashed group. Pin it with a click, then choose ${action} to compare.`
  if (group) {
    const value = form === 'min' ? 1 : 0
    const fixed = Object.entries(group.fixed).map(([name, bit]) => `${name}=${bit}`).join(', ')
    const count = group.cells.length
    const extra = group.cells.filter(cell => extraCells.includes(cell)).length
    const coverage = `${count} ${count === 1 ? 'cell' : 'cells'} set to ${value}`
    description = count
      ? `Group ${active + 1} · ${fixed || 'All inputs'} · ${coverage}${extra ? `, ${extra} extra` : ''}.`
      : `Term ${active + 1} covers no cells. It is always ${1 - value}.`
  }
  return (
    <>
      <TermButtons label="Your answer terms" form={form} inspection={inspection}/>
      <small role="status">{description}</small>
    </>
  )
}

export default function Feedback({ feedback, answer, attempt, showSolution = true, timedOut, mapWrong, comparing }) {
  const { kind, message, submitted, minimum, missing, extra } = feedback
  const correct = kind === 'correct'
  const interactive = attempt.groups.length > 0
  const heading = correct && mapWrong ? 'Your expression is correct'
    : correct && timedOut ? 'Correct, but out of time' : headings[kind]
  return (
    <div className="stack tight" role={interactive ? undefined : 'status'}>
      <h2 className={correct ? 'positive' : 'warning'}>{heading}</h2>
      {(!correct || timedOut || mapWrong) && answer && (
        <div className="submitted">
          <small>{timedOut ? 'Your answer at timeout' : 'Your answer'}</small>
          {interactive
            ? <SubmittedTerms inspection={attempt} extraCells={extra} showSolution={showSolution} comparing={comparing}/>
            : <p className="formula">{answer}</p>}
        </div>
      )}
      <p>{message}</p>
      {kind === 'nonminimal' && <div className="note">
        <p>You used {cost(submitted)}.</p>
        <p>A minimum answer uses {cost(minimum)}.</p>
      </div>}
      {missing.length > 0 && <p className="error">+ Missing cells · {missing.join(', ')}</p>}
      {extra.length > 0 && <p className="error">− Extra cells · {extra.join(', ')}</p>}
    </div>
  )
}
