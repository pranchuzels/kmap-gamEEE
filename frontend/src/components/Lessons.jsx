import { useState } from 'react'
import { lessons, checkLesson } from '../lessons'
import { analyzeGroup } from '../grouping'
import { coverage, firstIncomplete } from '../learning'
import { useGroups } from '../useGroups'
import { useGroupInspection } from '../useGroupInspection'
import Board, { GroupList, Terms } from './Board'
import Icon from './Icon'

function Exercise({ lesson, onComplete, advance, isLast }) {
  const { board, rule, explanation, hint, solution } = lesson
  const [verdict, setVerdict] = useState(null)
  const [example, setExample] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const editor = useGroups(board, () => setVerdict(null))
  const solved = verdict?.correct
  const groups = example ? solution.map(ids => analyzeGroup(board, ids)) : editor.groups
  const review = useGroupInspection(groups)

  function check() {
    const result = checkLesson(lesson, editor.groups)
    setVerdict(result)
    if (result.correct) onComplete()
  }

  return (
    <div className="workspace">
      <Board board={board} editor={editor} drawing={!example && !solved} review={review}
        missing={!example && verdict ? coverage(board, groups) : []}/>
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
            <div className="row between">
              <button className="text-button" aria-expanded={showHint} onClick={() => setShowHint(!showHint)}>
                <Icon name="hint"/> {showHint ? 'Hide hint' : 'Show hint'}
              </button>
              <button className="quiet" onClick={() => setExample(true)}>Show example</button>
            </div>
            {showHint && <p className="note">{hint}</p>}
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
