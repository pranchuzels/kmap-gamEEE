import { bitOrder } from './grouping.js'

export function submittedForm(board) {
  if (board.feedback?.kind !== 'wrong_form') return board.q_form
  return board.q_form === 'min' ? 'max' : 'min'
}

function compact(text) {
  return text.toUpperCase().replace(/\s/g, '').replace(/[‘’′]/g, "'")
}

// Keep the original spelling for the labels. A bare POS sum is one factor,
// while adjacent literals in a product are separate factors.
export function expressionLabels(answer, form) {
  if (answer === '0' || answer === '1') return [answer]
  if (form === 'min') return answer.split('+').map(term => term.trim())
  if (!answer.includes('(') && answer.includes('+')) return [answer]
  const parts = answer.match(/\([^()]+\)|[a-f](?:\s*['‘’′])?/gi) ?? []
  return compact(parts.join('')) === compact(answer) ? parts : []
}

export function submittedGroups(board) {
  const { submitted_answer: text, feedback } = board ?? {}
  if (!['wrong_values', 'nonminimal', 'wrong_form', 'different_groups'].includes(feedback?.kind)) return []
  return expressionGroups(board.q_num_var, submittedForm(board), text, feedback.terms)
}

export function expressionGroups(size, form, text, normalizedTerms) {
  const order = bitOrder[size]
  if (!Number.isInteger(size) || !order || !['min', 'max'].includes(form) ||
      typeof text !== 'string' || !text.trim() || text.length > 2048) return []

  const target = form === 'min' ? 1 : 0
  const allCells = Array.from({ length: 2 ** size }, (_, i) => i)
  const groups = []
  for (const [i, term] of expressionLabels(text.trim(), form).entries()) {
    // Feedback supplies normalized terms in order, except for constants and
    // wrong-form answers. Include forbidden cells so the mistake stays visible.
    const source = compact(normalizedTerms?.[i] ?? term)
    const literals = source.match(/[A-F]'?/g) ?? []
    if (source !== '0' && source !== '1' && (!literals.length ||
        literals.join(form === 'min' ? '' : '+') !== source.replace(/^\((.*)\)$/, '$1'))) return []

    const fixed = {}
    let empty = source === String(1 - target)
    for (const literal of literals.sort()) {
      const name = literal[0]
      if (!order.includes(name)) return []
      const value = literal.length === 1 ? target : 1 - target
      if (name in fixed && fixed[name] !== value) empty = true
      fixed[name] = value
    }
    if (empty) {
      groups.push({ term, cells: [], fixed: {}, eliminated: [] })
      continue
    }
    const bits = [...order].map(name => fixed[name])
    const cells = allCells.filter(cell =>
      bits.every((bit, j) => bit === undefined || bit === ((cell >> (size - 1 - j)) & 1))
    )
    const eliminated = [...order].filter(name => !(name in fixed)).sort()
    groups.push({ term, cells, fixed, eliminated })
  }
  return groups
}
