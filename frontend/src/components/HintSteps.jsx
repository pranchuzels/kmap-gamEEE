import Icon from './Icon'

export default function HintSteps({ hints, disabled = false, children }) {
  const { step, description, advance, reset, reverse, pending } = hints
  const reviewing = description?.groupIndex != null
  const labels = reviewing
    ? ['Show hint', 'Compare cells', description.groupIndex + 1 === description.groupCount ? 'Finish hints' : 'Next group']
    : reverse
      ? ['Show hint', 'Find fixed values', 'Locate a cell', 'Show group', 'Next term']
      : ['Show hint', 'Next hint', 'Next hint', 'Show term', 'Next uncovered cell']
  const listCells = step === (reverse ? 4 : 3) && description.cells.length > 1
  return (
    <div className="hint-panel">
      <div className="row between">
        {step === 0 ? <strong className="row"><Icon name="check"/> Hints complete</strong> : (
          <button className="text-button" disabled={disabled || (reverse && pending && step === 4)} onClick={advance}>
            <Icon name="hint"/> {labels[step ?? 0]}
          </button>
        )}
        {description && <button className="quiet" disabled={disabled} onClick={reset}>Clear hints</button>}
        {children}
      </div>
      {description && <div className="note" role="status">
        {reviewing ? (
          <strong className="block">Group {description.groupIndex + 1} of {description.groupCount} ·{' '}
            <span className="formula">{description.label}</span>
          </strong>
        ) : step > 0 && <strong>Hint {step} of 4 · </strong>}
        {description.message}
        {listCells && <small>Cells · {description.cells.join(', ')}</small>}
        {description.term && <> The term is <strong className="formula">{description.term}</strong>.</>}
      </div>}
    </div>
  )
}
