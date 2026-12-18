import { useState } from 'react'
import { lessons, checkLesson } from '../lessons'
import { analyzeGroup } from '../grouping'
import { coverage, firstIncomplete } from '../learning'
import { useHintedGroups } from '../useHintedGroups'
import { useGroupInspection } from '../useGroupInspection'
import Board, { GroupList, Terms } from './Board'
import Icon from './Icon'
import HintSteps from './HintSteps'

function Exercise({ lesson, onComplete, advance, isLast }) {
  const { board, rule, explanation, solution } = lesson
  const [verdict, setVerdict] = useState(null)
  const [example, setExample] = useState(false)
  const { editor, hints } = useHintedGroups(board, () => setVerdict(null), { lesson })
  const solved = verdict?.correct
  const drawing = !example && !solved
  // A correct reverse drawing can be made in any order. Keep the prompt's
  // term order and colors when showing the worked or completed expression.
  const groups = example || (board.reverse && solved)
    ? solution.map(ids => analyzeGroup(board, ids))
    : editor.groups
  const review = useGroupInspection(groups)
  const showExample = <button className="quiet" onClick={() => setExample(true)}>Show example</button>

  function check() {
    const result = checkLesson(lesson, editor.groups)
    setVerdict(result)
    if (result.correct) onComplete()
  }

  return (
    <div className="workspace lesson">
      <Board board={board} editor={editor} drawing={drawing} review={review}
        hintCells={drawing ? hints.description?.cells : []}
        missing={drawing && verdict && !board.reverse ? coverage(board, groups) : []}/>
      <section className="panel tools stack">
        <h2>{solved ? 'Lesson complete' : example ? 'Worked example' : 'How it works'}</h2>
        {example || solved ? (
          <>
            {solved && <p role="status" className="success">{verdict.message}</p>}
            <Terms board={board} inspection={review}/>
            <p>{explanation}</p>
            {example
              ? <button className="primary wide" onClick={() => { setExample(false); review.pin(null) }}>
                <Icon name="back"/> Back to my groups
              </button>
              : <button className="primary wide" onClick={advance}>
                {isLast ? 'Finish lessons' : 'Next lesson'} <Icon name="arrow"/>
              </button>}
          </>
        ) : (
          <>
            <p>{rule}</p>
            <GroupList board={board} editor={editor}/>
            {verdict && <p role="status" className="note warning">{verdict.message}</p>}
            <button disabled={!groups.length || editor.pending}
              className="primary wide" onClick={check}>Check groups <Icon name="check"/></button>
            <HintSteps hints={hints}>{showExample}</HintSteps>
          </>
        )}
      </section>
    </div>
  )
}

export default function Lessons({ done, complete, home }) {
  const [index, setIndex] = useState(() => firstIncomplete(done, lessons.length))
  const lesson = lessons[index]
  const isLast = index === lessons.length - 1
  function goTo(next) {
    setIndex(next)
    window.scrollTo(0, 0)
  }
  function advance() {
    if (isLast) return home()
    goTo(index + 1)
  }

  return (
    <>
      <div className="activity-head">
        <div>
          <div className="eyebrow">Lesson {index + 1} of {lessons.length}</div>
          <h1>{lesson.title}</h1>
          <p className="objective">{lesson.objective}</p>
        </div>
        <label className="field">
          {done.size} of {lessons.length} complete
          <select aria-label="Choose a lesson" value={index} onChange={e => goTo(Number(e.target.value))}>
            {lessons.map(({ title }, i) =>
              <option key={title} value={i}>{i + 1}. {title} {done.has(i) && '✓'}</option>
            )}
          </select>
        </label>
      </div>
      <Exercise key={index} lesson={lesson} onComplete={() => complete(index)}
        advance={advance} isLast={isLast}/>
    </>
  )
}
