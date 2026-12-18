import { useState } from 'react'
import './App.css'
import Register from './components/register'
import AnswerCard from './components/AnswerCard'
import TimeAttackCard from './components/TimeAttackCard'
import Survival from './components/Survival'
import Lessons from './components/Lessons'
import TutorialPanel from './components/TutorialPanel'
import Visualizer from './components/Visualizer'
import About from './components/About'
import Icon from './components/Icon'
import { lessons } from './lessons'
import { completedLessons, saveLessons } from './learning'

function App() {
  const [section, setSection] = useState('play')
  const [game, setGame] = useState(null)
  const [options, setOptions] = useState({
    name: '', difficulty: 'medium', mode: 'practice', allowX: true, forms: ['min', 'max'], reverse: false,
  })
  const [loading, setLoading] = useState(false)
  const [theme, setTheme] = useState(document.documentElement.dataset.theme)
  const [done, setDone] = useState(() => completedLessons(lessons.length))
  const light = theme === 'light'

  function toggleTheme() {
    const next = light ? 'dark' : 'light'
    document.documentElement.dataset.theme = next
    setTheme(next)
    try {
      localStorage.setItem('kmap.theme', next)
    } catch {
      // Keep the selected theme for this visit.
    }
  }

  function navigate(next) {
    if (loading) return
    const ranked = game?.is_time_attack || game?.is_survival || game?.difficulty === 4
    if (ranked && !game.game_over && !game.completed && !game.reviewing &&
        !window.confirm('Leave this challenge? The clock keeps running while you are away.')) return
    setGame(null)
    setSection(next)
    window.scrollTo(0, 0)
  }

  function complete(index) {
    const updated = new Set(done).add(index)
    saveLessons(updated)
    setDone(updated)
  }

  const home = () => navigate('play')
  const controls = { game, setGame, loading, setLoading, home }
  return (
    <>
      <img className="site-watermark" src={`${import.meta.env.BASE_URL}logo.png`} alt="" draggable="false"/>
      <header className="site-header">
        <div className="site-inner">
          <button className="brand" onClick={home} disabled={loading} aria-label="K-Map GamEEE home" title="Home">
            <svg width="35" height="35" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <rect width="36" height="36" rx="10" fill="var(--primary)" />
              <g stroke="var(--on-primary)" strokeWidth="2.5">
                <rect x="7" y="8" width="22" height="8" rx="4"/>
                <rect x="20" y="8" width="9" height="20" rx="4.5"/>
              </g>
              <circle cx="11" cy="24" r="3.5" fill="var(--on-primary)"/>
            </svg>
            <span>K-Map <span>GamEEE</span></span>
          </button>
          <div className="header-tools">
            <button className="quiet" disabled={loading} onClick={() => navigate('about')}>
              <Icon name="info" size={18}/> About
            </button>
            <button className="theme-switch" onClick={toggleTheme} title={light ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'}>
              <Icon name={light ? 'moon' : 'sun'} size={17}/>{light ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      </header>
      <main>
        {['learn', 'sandbox', 'visualizer'].includes(section) && (
          <div className="home-link">
            <button className="secondary compact" onClick={home}>
              <Icon name="back" size={17}/> Back to Home
            </button>
          </div>
        )}
        {section === 'about' ? <About onBack={home} /> :
          section === 'learn' ? <Lessons done={done} complete={complete} home={home} /> :
          section === 'sandbox' ? <TutorialPanel /> :
          section === 'visualizer' ? <Visualizer theme={theme}/> :
          !game ? <Register {...controls} options={options} setOptions={setOptions}
            navigate={navigate} done={done} /> :
          game.is_survival ? <Survival {...controls} /> :
          game.is_time_attack ? <TimeAttackCard {...controls} /> :
          <AnswerCard {...controls} />}
      </main>
    </>
  )
}

export default App
