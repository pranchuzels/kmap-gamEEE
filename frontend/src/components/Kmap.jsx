import { useRef, useState } from 'react'
import { cellNumber } from '../game'
import { bitOrder, groupingsFor } from '../grouping'
import { groupAtCell, groupPieces, neighbor, selectRectangle } from './kmapGeometry'
import './Kmap.css'

const grayLabels = bits => bits === 1 ? ['0', '1'] : ['00', '01', '11', '10']

function Outlines({ pieces, inspection, submitted }) {
  const Outline = inspection ? 'button' : 'div'
  const active = inspection?.active
  return (
    <div className="km-outlines" aria-hidden={!inspection} data-submitted={submitted}>
      {pieces.map(({ group, first, order, row, col, bottom, right, open, lane }, index) => (
        <Outline key={index} className="km-outline" data-group={group} data-open={open}
          type={inspection ? 'button' : undefined}
          tabIndex={inspection && !first ? -1 : undefined}
          aria-label={inspection ? `${submitted ? 'Your group' : 'Group'} for ${inspection.groups[group].term}` : undefined}
          {...inspection?.buttonProps(group)}
          data-focus={active == null ? undefined : active === group ? 'active' : 'muted'}
          style={{
            order,
            gridArea: `${row + 1} / ${col + 1} / ${bottom + 1} / ${right + 1}`,
            '--km-color': inspection?.color(group) ?? `var(--group-${group % 8})`,
            '--km-inset': `${(lane % 4) * 3}px`,
          }}
        />
      ))}
    </div>
  )
}

export default function Kmap({
  num_var: size, form, terms = [], dont_cares: xs = [], cellValues, onToggleCell,
  groupings = [], inspection, comparison, selected = [], onSelect, missing = [], extra = [],
}) {
  const drag = useRef(null)
  const [preview, setPreview] = useState(null)
  const [focus, setFocus] = useState({})
  const drawing = Boolean(onSelect)
  const interactive = drawing || Boolean(onToggleCell)
  const Cell = interactive ? 'button' : 'div'
  const axes = bitOrder[size]
  const columns = axes.slice(size === 2 ? -1 : -2)
  const rows = axes.slice(Math.max(0, size - 4), -columns.length)
  const xLabels = grayLabels(columns.length)
  const yLabels = grayLabels(rows.length)
  const layers = Math.ceil(2 ** size / 16)
  const target = form === 'min' ? 1 : 0
  const marked = drawing && preview ? preview : selected
  // Draw just the inspected submission, even if the answer contains many
  // repeated terms. Keep its original index for pinning and the term color.
  const compared = comparison?.groups[comparison.active]
  const submitted = compared ? groupingsFor({ q_num_var: size }, [compared])
    .map(([, ...geometry]) => [comparison.active, ...geometry]) : []

  function start(event, position) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, first: position, last: position }
    setPreview(selectRectangle(selected, position, position, size))
  }

  function cancel() {
    drag.current = null
    setPreview(null)
  }

  function move(event) {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    // Pointer capture keeps touch drags alive across gaps and layers, so
    // find the cell under the pointer independently of the event target.
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-pos]')
    if (hit && event.currentTarget.contains(hit)) {
      const position = Number(hit.dataset.pos)
      if (position !== current.last) {
        current.last = position
        setPreview(selectRectangle(selected, current.first, current.last, size))
      }
    }
    if (event.type === 'pointerup') {
      cancel()
      if (hit || current.first !== current.last) {
        onSelect?.(selectRectangle(selected, current.first, current.last, size))
      }
    }
  }

  function navigate(event) {
    if (event.key === 'Escape' && drag.current) {
      cancel()
      return
    }
    if (event.target.dataset.pos === undefined) return
    const position = Number(event.target.dataset.pos)
    const next = neighbor(position, event.key, size)
    if (next == null) return
    event.preventDefault()
    event.currentTarget.querySelector(`[data-pos="${next}"]`)?.focus()
  }

  function layerView(_, layer) {
    const caption = [...axes.slice(0, Math.max(0, size - 4))].map((letter, i) =>
      `${letter} = ${(layer >> (size - 5 - i)) & 1}`
    ).join(' · ')
    const pieces = groupPieces(groupings, layer, inspection?.pinned)
    const cells = Array.from({ length: Math.min(16, 2 ** size) }, (_, index) => {
      const position = layer * 16 + index
      const term = cellNumber(position, size)
      const raw = cellValues?.[position] ?? (xs.includes(term) ? 'x' : terms.includes(term) ? target : 1 - target)
      const value = raw === 'x' ? 'X' : raw
      const row = Math.floor(index / xLabels.length)
      const col = index % xLabels.length
      const groups = pieces.filter(p => p.row <= row && row < p.bottom && p.col <= col && col < p.right)
      const hovered = groupAtCell(groups)
      const error = missing.includes(term) ? 'missing' : extra.includes(term) ? 'extra' : undefined
      const chosen = marked.includes(term)
      const description = [
        `${rows} ${yLabels[row]}`, `${columns} ${xLabels[col]}`, caption, error,
        ...groups.map(p => `group ${p.group + 1}`),
      ].filter(Boolean).join(', ')
      const controls = interactive ? {
        type: 'button',
        ...(hovered !== undefined && inspection?.hoverProps(hovered)),
        tabIndex: index === (focus[layer] ?? 0) % Math.min(16, 2 ** size) ? 0 : -1,
        onFocus: () => setFocus(previous => ({ ...previous, [layer]: index })),
        'aria-pressed': drawing ? chosen : undefined,
        onPointerDown: drawing ? event => start(event, position) : undefined,
        onClick: event => {
          if (!drawing) onToggleCell(position)
          // Pointer input already committed on release. Native keyboard
          // activation and assistive technology clicks have no click count.
          else if (!event.detail) onSelect(selectRectangle(selected, position, position, size))
        },
      } : { role: 'img' }

      return (
        <Cell key={term} {...controls}
          className="km-cell" data-cell={term} data-pos={position}
          data-kind={value === 'X' ? 'x' : value === target ? 'target' : 'other'}
          data-chosen={chosen || undefined} data-error={error}
          aria-label={`Cell ${term}, value ${value}`} aria-description={description}>
          <span className="km-number">{term}</span>
          <span className="km-value">{value}</span>
          {(error || chosen) && (
            <span className="km-flag" aria-hidden="true">
              {error === 'missing' ? '+' : error === 'extra' ? '−' : '✓'}
            </span>
          )}
        </Cell>
      )
    })

    return (
      <div key={layer} className="km-layer" role="group"
        aria-label={`${caption ? caption + ', ' : ''}rows ${rows}, columns ${columns}`}>
        {caption && <div className="km-caption">{caption}</div>}
        <div className="km-axes">
          <div className="km-corner" aria-hidden="true">
            <svg viewBox="0 0 50 40" preserveAspectRatio="none">
              <path d="M2 2 L48 38" stroke="currentColor" strokeWidth="1.5"/>
            </svg>
            <span>{columns}</span><span>{rows}</span>
          </div>
          <div className="km-x" aria-hidden="true">{xLabels.map(x => <span key={x}>{x}</span>)}</div>
          <div className="km-y" aria-hidden="true">{yLabels.map(y => <span key={y}>{y}</span>)}</div>
          <div className="km-cells">
            {cells}
            {submitted.length > 0 && (
              <Outlines submitted pieces={groupPieces(submitted, layer)} inspection={comparison}/>
            )}
            <Outlines pieces={pieces} inspection={inspection} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="km-board" data-drawing={drawing || undefined} data-dragging={preview !== null || undefined} data-size={size}
      onKeyDown={interactive ? navigate : undefined}
      onPointerMove={move} onPointerUp={move} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <div className="km-layers" data-multi={layers > 1 || undefined}
        style={{ '--km-columns': xLabels.length, '--km-rows': yLabels.length }}>
        {Array.from({ length: layers }, layerView)}
      </div>
    </div>
  )
}
