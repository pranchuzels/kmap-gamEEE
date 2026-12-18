import { useState } from 'react'
import Leaderboard from './Leaderboard'
import Icon from './Icon'
import './Survival.css'

export default function SurvivalRules({ active }) {
  const [showScores, setShowScores] = useState(false)
  return (
    <div className="daily-note note stack tight survival-rules" inert={!active}>
      {active && showScores ? <Leaderboard close={() => setShowScores(false)}/> : (
        <>
          <h3 className="row"><Icon name="heart"/> Three lives, one run</h3>
          <p>Simplify, draw, optimize or find the error. Earn a point per solve. A mistake or timeout costs a life.</p>
          <p>Each problem gets 60 seconds, rising to 120 after 5 solves and 180 after 10. After losing a life, the timer waits until you choose <b>Next problem</b>.</p>
          <button type="button" className="text-button" onClick={() => setShowScores(true)}>
            <Icon name="trophy" size={16}/> View Survival leaderboard
          </button>
        </>
      )}
    </div>
  )
}
