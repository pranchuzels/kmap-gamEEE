import Icon from './Icon'

export default function About({ onBack }) {
  return (
    <div className="about-page">
      <div className="row between home-link">
        <button className="secondary compact" onClick={onBack}>
          <Icon name="back" size={17}/> Back to Home
        </button>
        <a href="https://github.com/pranchuzels/kmap-gamEEE" target="_blank" rel="noopener noreferrer">
          View on GitHub <Icon name="external" size={16}/>
        </a>
      </div>
      <article className="panel about">
        <h1>About K-Map GamEEE</h1>
        <blockquote>
          “While K-map solvers are already present online, question generators are hard to find.{' '}
          <span className="game-name">K-map GamEEE</span> allows EEE students to practice their Boolean minimization skills while
          flexing their knowledge in our game leaderboards!”
        </blockquote>

        <section>
          <h2>Our story</h2>
          <dl className="about-story">
            <div>
              <dt>Early 2025</dt>
              <dd>
                <strong>Adelson</strong> and <strong>Lawrence</strong> wanted a simulator
                that would give EEE 143 students a fresh K-map each time they finished one.
                When they couldn’t find one they liked, they came up with <span className="game-name">K-Map GamEEE</span>.{' '}
                <strong>Francois</strong>, then a student assistant, built the first version.
              </dd>
            </div>
            <div>
              <dt>By early 2026</dt>
              <dd>
                Student assistants <strong>Shaira</strong> and <strong>Isaac</strong> had
                expanded the game to five- and six-variable maps. They also added a tutorial mode,
                timed challenges, and leaderboards.
              </dd>
            </div>
            <div>
              <dt>By late 2026</dt>
              <dd>
                <strong>Adelson</strong> overhauled the interface and added new practice modes,
                guided lessons, and step-by-step hints. He also built interactive visualizations
                so students could unwrap a torus into a flat K-map and explore how cells connect
                across layers.
              </dd>
            </div>
            <div>
              <dt>Today</dt>
              <dd>
                <strong>Adelson</strong> and <strong>Francois</strong> maintain <span className="game-name">K-Map GamEEE</span>.
              </dd>
            </div>
          </dl>
        </section>

        <section>
          <h2>Original Credits</h2>
          <ul className="about-credits">
            <li><strong>Adelson Chua</strong> — The Dreamer</li>
            <li><strong>Lawrence Quizon</strong> — The Mastermind</li>
            <li><strong>Francois Abedejos</strong> — Pioneering Developer</li>
            <li><strong>Shaira Rodriguez</strong> — Feature developer (Expansion pack 1)</li>
            <li><strong>Isaac Sy</strong> — Feature developer (Expansion pack 2)</li>
          </ul>
        </section>

        <footer>
          <p>Development is ongoing, and feedback is appreciated!</p>
          <p><em>Dedicated to the crazy ones, the ones who see things differently.</em></p>
          <p>From EEEI, UP Diliman for EEE 143 students</p>
        </footer>
      </article>
    </div>
  )
}
