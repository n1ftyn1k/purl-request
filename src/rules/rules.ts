import type { Basket, Entry, Move, PrStatus, State, Yarn } from '../types.js'
import { checkLines } from './text.js'

export const newBasket = (): Basket => ({ holly: 5, pine: 5, cream: 6, tinsel: 8 })

/** Letters need contrast. Holly on pine, for one, is unreadable and invisible to many color-blind people. */
const READABLE = new Set(
  ['holly cream', 'holly lime', 'holly tinsel', 'pine cream', 'pine lime', 'pine tinsel', 'pink cream', 'pink lime'],
)
export const readable = (a: Yarn, b: Yarn): boolean => READABLE.has(`${a} ${b}`) || READABLE.has(`${b} ${a}`)

const inBasket = (yarn: Yarn): yarn is keyof Basket => yarn !== 'pink' && yarn !== 'lime'
const left = (basket: Basket, yarn: Yarn) => (inBasket(yarn) ? basket[yarn] : Infinity)

function yarns(move: Move): Yarn[] {
  switch (move.kind) {
    case 'row': return [move.yarn]
    case 'slogan':
    case 'guilt': return [move.yarn, move.on]
    case 'tinsel': return ['tinsel']
    case 'thanks': return []
  }
}

export function legalKinds(state: State, pr: PrStatus): Move['kind'][] {
  const kinds: Move['kind'][] = ['row', state.pending.length ? 'slogan' : 'guilt']
  if (state.basket.tinsel > 0) kinds.push('tinsel')
  if (pr === 'merged' && state.pr && !state.pr.reacted) kinds.push('thanks')
  return kinds
}

export function check(move: Move, state: State, pr: PrStatus): { ok: true } | { ok: false; why: string } {
  if (!legalKinds(state, pr).includes(move.kind)) return { ok: false, why: `"${move.kind}" is not possible right now` }
  const empty = yarns(move).find(yarn => left(state.basket, yarn) <= 0)
  if (empty) return { ok: false, why: `the ${empty} yarn has run out` }
  if (move.kind === 'slogan' || move.kind === 'guilt') {
    if (!readable(move.yarn, move.on)) return { ok: false, why: `nobody can read ${move.yarn} letters on ${move.on}` }
    const why = checkLines(move.lines)
    if (why) return { ok: false, why }
  }
  return { ok: true }
}

export function apply(state: State, entry: Entry): State {
  const basket = { ...state.basket }
  for (const yarn of new Set(yarns(entry.move))) if (inBasket(yarn)) basket[yarn] = Math.max(0, basket[yarn] - 1)
  const next: State = { ...state, basket, entries: [...state.entries, entry] }
  if (entry.move.kind === 'thanks') {
    basket.cream += 1
    if (state.pr) next.pr = { ...state.pr, reacted: true }
  }
  return next
}
