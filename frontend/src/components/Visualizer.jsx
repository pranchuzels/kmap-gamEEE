import { Fragment, useMemo, useState } from 'react'
import { mapAxes } from '../grouping'
import { tileColors } from '../mapSurface'
import { describeCell, layersFor } from '../visualizerCells'
import Icon from './Icon'
import useSurfaceView from '../useSurfaceView'
import SurfaceCanvas from './SurfaceCanvas'
import './Visualizer.css'

const gray = ['00', '01', '11', '10']

function ViewControls({ controls, size }) {
  const { view, change, wrapping, unfold, reset } = controls
  return (
    <div className="surface-adjust">
      {size === 4 ? <>
        <button className="primary compact" onClick={unfold}>
          <Icon name={wrapping ? 'torus' : 'grid'}/>{wrapping ? 'Wrap back' : 'Unwrap'}
        </button>
        <div className="surface-range">
          <input aria-label="Unwrap K-map" type="range" min="0" max="100"
            value={Math.round(view.unwrap * 100)}
            onChange={e => change({ unwrap: Number(e.target.value) / 100 })}/>
          <small>
            <button onClick={() => change({ unwrap: 0 })}>Donut</button>
            <button onClick={() => change({ unwrap: .56 })}>Tube</button>
            <button onClick={() => change({ unwrap: 1 })}>Flat</button>
          </small>
        </div>
      </> : <>
        <label className="field" htmlFor="layer-gap">Layer spacing</label>
        <div className="surface-range">
          <input id="layer-gap" type="range" min=".6" max="3.4" step=".02"
            value={view.spacing} onChange={e => change({ spacing: Number(e.target.value) })}/>
          <small><span>Close</span><span>Apart</span></small>
        </div>
      </>}
      <button className="secondary compact" onClick={reset} title="Reset view" aria-label="Reset view">
        <Icon name="reset"/><span>Reset</span>
      </button>
    </div>
  )
}

function Readout({ size, active, detail, layer, pick }) {
  if (!detail) return (
    <div className="surface-readout note">
      <button className="text-button" onClick={() => pick(layer * 16)}>
        Try cell {layer * 16}<Icon name="arrow" size={15}/>
      </button>
      <p>{size === 4
        ? 'The four corners meet on the donut. Select a cell in either view to see its neighbors.'
        : 'Select a cell to see which neighbors sit at the same position on other layers.'}</p>
    </div>
  )
  const { rows, columns } = mapAxes(size)
  const { neighbors, col, row, colBits, rowBits } = detail
  const across = [
    col === 0 && `left to ${neighbors[1]}`, col === 3 && `right to ${neighbors[1]}`,
    row === 0 && `up to ${neighbors[3]}`, row === 3 && `down to ${neighbors[3]}`,
  ].filter(Boolean)
  return (
    <div className="surface-readout note">
      <div className="row between">
        <strong>Cell {active}</strong>
        <span className="subtle">{rows} {rowBits} · {columns} {colBits}</span>
      </div>
      <p>Neighbors {neighbors.join(', ')}</p>
      <div className="subtle">{size > 4 ? `On other layers · ${neighbors.slice(4).join(' and ')}` :
        across.length ? `Wrap ${across.join(' and ')}.` :
        'Each move changes one bit.'}</div>
    </div>
  )
}

function FlatMap({ size, layers, currentLayer, chooseLayer, active, detail, pinned, pick, hover }) {
  const axes = mapAxes(size)
  const { cells, label } = layers.find(layer => layer.layer === currentLayer)
  return (
    <section className="panel surface-reference">
      <div className="row between">
        <h2>Flat map</h2>
        {size === 4 ? <span className="subtle">4 × 4</span> :
          <div className="surface-layers row" role="group" aria-label="Choose layer">
            <span>{axes.layers}</span>
            {layers.map(({ layer, label }) => (
              <button key={layer} aria-pressed={layer === currentLayer} aria-label={label}
                onClick={() => chooseLayer(layer)}>
                {layer.toString(2).padStart(axes.layers.length, '0')}
              </button>
            ))}
          </div>}
      </div>
      <div className="surface-grid" role="group" aria-label={label || 'Four-variable flat map'}>
        <div className="surface-axes"><span>{axes.columns}</span><span>{axes.rows}</span></div>
        {gray.map(bits => <span key={bits}>{bits}</span>)}
        {gray.map((bits, row) => (
          <Fragment key={bits}>
            <span>{bits}</span>
            {cells.slice(row * 4, row * 4 + 4).map((id, col) => {
              const neighbor = detail?.neighbors.includes(id)
              return (
                <button key={id} style={{ backgroundColor: tileColors[row * 4 + col] }}
                  aria-label={`Cell ${id}, ${axes.rows} ${bits}, ${axes.columns} ${gray[col]}`}
                  aria-pressed={pinned === id}
                  data-active={active === id} data-neighbor={neighbor} data-dim={!!detail && active !== id && !neighbor}
                  onPointerEnter={e => { if (e.pointerType !== 'touch') hover(id) }}
                  onPointerLeave={() => hover(null)} onFocus={() => hover(id)} onBlur={() => hover(null)}
                  onClick={() => pick(id)}>
                  <span>{id}</span>
                </button>
              )
            })}
          </Fragment>
        ))}
      </div>
      <Readout {...{ size, active, detail, pick }} layer={currentLayer}/>
    </section>
  )
}

function Viewer({ size, theme }) {
  const controls = useSurfaceView(size)
  const { zoom, view } = controls
  const layers = useMemo(() => layersFor(size), [size])
  const [layer, setLayer] = useState(0)
  const [pinned, setPinned] = useState(null)
  const [hovered, hover] = useState(null)
  const active = hovered ?? pinned
  const detail = active == null ? null : describeCell(size, active)
  const currentLayer = detail?.layer ?? layer
  function chooseLayer(next) {
    hover(null)
    setLayer(next)
    if (pinned != null) setPinned(next * 16 + pinned % 16)
  }
  function pick(id, turn = true) {
    hover(null)
    setPinned(id === pinned ? null : id)
    if (id == null) return
    const cell = describeCell(size, id)
    setLayer(cell.layer)
    if (turn && id !== pinned) controls.turnTo(cell.row, cell.col)
  }
  return (
    <div className="surface-panels">
      <section className="panel surface-stage">
        <div className="row between surface-toolbar">
          <h2>{size === 4 ? '3D view' : `${layers.length} layers`}</h2>
          <div className="surface-zoom row">
            <button aria-label="Zoom out" onClick={() => zoom(1 / 1.2)} disabled={view.zoom <= .6}>
              <Icon name="minus"/>
            </button>
            <span>{Math.round(view.zoom * 100)}%</span>
            <button aria-label="Zoom in" onClick={() => zoom(1.2)} disabled={view.zoom >= 2.5}>
              <Icon name="plus"/>
            </button>
          </div>
        </div>
        <div className="surface-viewport">
          <SurfaceCanvas {...{ size, layers, theme, currentLayer, active, controls }}
            neighbors={detail?.neighbors ?? []} onHover={hover} onPick={id => pick(id, false)}/>
        </div>
        <small className="surface-guide">
          {size === 4 && view.unwrap === 1 ? 'Select a cell to trace its neighbors' : 'Drag to rotate'}
          {' · Scroll or pinch to zoom'}
        </small>
        <ViewControls {...{ controls, size }}/>
      </section>
      <FlatMap {...{ size, layers, currentLayer, chooseLayer, active, detail, pinned, pick, hover }}/>
    </div>
  )
}

export default function Visualizer({ theme }) {
  const [size, setSize] = useState(4)
  return (
    <div className="visualizer">
      <div className="row between surface-heading">
        <div>
          <h1>K-maps are donuts</h1>
          <p>{size === 4 ? 'Join opposite edges of a 4 × 4 map and you get a torus. Unwrap it to see why.' :
            size === 5 ? 'One extra bit gives two layers. Matching cells on the two maps are neighbors.' :
            'Two extra bits give four layers. In Gray code, even the first and last layers are neighbors.'}</p>
        </div>
        <div className="segments" role="group" aria-label="Variables">
          {[4, 5, 6].map(n => <button key={n} aria-pressed={size === n} onClick={() => setSize(n)}>
            {n} variables
          </button>)}
        </div>
      </div>
      <Viewer key={size} size={size} theme={theme}/>
    </div>
  )
}
