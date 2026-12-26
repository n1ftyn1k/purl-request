export type Tasteful = 'holly' | 'pine' | 'cream'
export type Yarn = Tasteful | 'pink' | 'lime' | 'tinsel'
/** Pink and lime are not in the basket because they never run out. */
export type Basket = Record<Tasteful | 'tinsel', number>

export interface Source {
  repo: string
  id: string
  text: string
  url: string
  at: string
}

export type Move =
  | { kind: 'row'; yarn: Yarn; pattern: 'plain' | 'zigzag' | 'trees' }
  | { kind: 'slogan'; lines: string[]; yarn: Yarn; on: Yarn }
  | { kind: 'guilt'; lines: string[]; yarn: Yarn; on: Yarn }
  | { kind: 'tinsel' }
  | { kind: 'thanks' }

export interface Entry {
  id: string
  at: string
  move: Move
  remark: string
  source?: Source
  remembered?: string
  catchUp: boolean
}

export type PrStatus = 'none' | 'open' | 'merged' | 'closed'

export interface Seen {
  commits: Source[]
  pr: PrStatus
  /** Repos that could not be read this time. */
  failed: string[]
}

export interface State {
  version: 1
  basket: Basket
  entries: Entry[]
  seenIds: string[]
  pending: Source[]
  since: string
  pr?: { number: number; openedAt: string; reacted: boolean }
}

/** The only shape of state.json that leaves the Sprite. */
export interface PublicState {
  basket: Basket
  entries: Entry[]
  prUrl?: string
}
