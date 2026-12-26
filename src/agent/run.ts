import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { apply, check, legalKinds } from '../rules/rules.js'
import { cleanRemark } from '../rules/text.js'
import type { Entry, Move, PrStatus, Source, State } from '../types.js'
import type { GitHub } from './github.js'
import type { Memory } from './memory.js'
import { BadAnswer, type Choice, type Nana } from './nana.js'
import { emptyState, load, save } from './store.js'

const HOUR = 3_600_000
const KEEP = 48 * HOUR
const STALE_LOCK = HOUR / 4
const SHOWN = 5

export interface Deps extends Pick<GitHub, 'readSeen'>, Memory, Nana {
  dir: string
  now: () => Date
  publish: (state: State) => Promise<State['pr']>
}

/** Runs the work unless another run is busy. A lock left behind by a crash expires. */
async function alone<T>(dir: string, work: () => Promise<T>): Promise<T | undefined> {
  const lock = join(dir, 'lock')
  mkdirSync(dir, { recursive: true })
  const age = statSync(lock, { throwIfNoEntry: false })?.mtimeMs
  if (age !== undefined && Date.now() - age > STALE_LOCK) rmSync(lock)
  try {
    writeFileSync(lock, '', { flag: 'wx' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return undefined
    throw error
  }
  try {
    return await work()
  } finally {
    rmSync(lock, { force: true })
  }
}

/** Asks her, asks once more if the answer can't be knitted, then settles for a plain row. */
async function decide(deps: Deps, state: State, pr: PrStatus, candidates: Source[], kinds: Move['kind'][], catchUp = false): Promise<Entry> {
  const memories: Record<string, string> = {}
  await Promise.all(candidates.map(async source => {
    const memory = await deps.recall(source)
    if (memory) memories[source.id] = memory
  }))
  const entry = (choice: Choice, source?: Source): Entry => ({
    id: randomUUID(), at: deps.now().toISOString(), move: choice.move, remark: choice.remark, catchUp,
    ...(source && { source }), ...(source && choice.usedMemory && memories[source.id] && { remembered: memories[source.id] }),
  })
  let complaint: string | undefined
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const choice = await deps.chooseMove(state, candidates, memories, kinds, complaint)
      const verdict = check(choice.move, { ...state, pending: candidates }, pr)
      const remark = cleanRemark(choice.remark)
      if (verdict.ok && remark) return entry({ ...choice, remark }, candidates.find(source => source.id === choice.sourceId))
      complaint = verdict.ok ? 'the remark is too long or uses characters that are not allowed' : verdict.why
    } catch (error) {
      if (!(error instanceof BadAnswer)) throw error
      complaint = error.message
    }
    console.warn(`She has to try again: ${complaint}`)
  }
  return entry({ move: { kind: 'row', yarn: 'pink', pattern: 'plain' }, remark: 'I dropped my glasses.', usedMemory: false })
}

export const wakeUp = (deps: Deps): Promise<Entry | undefined> => alone(deps.dir, async () => {
  let state = load(deps.dir) ?? emptyState(deps.now())
  const { commits, pr } = await deps.readSeen(state)
  await deps.remember(commits)

  const oldest = deps.now().getTime() - KEEP
  const pending = [...state.pending, ...commits].filter(source => Date.parse(source.at) >= oldest)
  state = { ...state, seenIds: [...state.seenIds, ...commits.map(source => source.id)], pending }

  const legal = legalKinds(state, pr)
  const thanks = legal.includes('thanks')
  const entry = await decide(deps, state, pr, thanks ? [] : pending.slice(-SHOWN), thanks ? ['thanks'] : legal)

  state = apply({ ...state, pending: pending.filter(source => source.id !== entry.source?.id) }, entry)
  // Saved before the pull request, so a failure there can't make her knit the same commit twice.
  save(deps.dir, state)
  save(deps.dir, { ...state, pr: await deps.publish(state) })
  return entry
})

/** Knits the first sweater: two slogans, then a decorative row, until every commit has been offered once. */
export async function catchUp(deps: Deps, since: string, turns: number): Promise<Entry[]> {
  const entries = await alone(deps.dir, async () => {
    if (load(deps.dir)?.entries.length) throw new Error('the sweater already has rows')
    let state: State = { ...emptyState(deps.now()), since }
    const { commits, failed } = await deps.readSeen(state)
    if (failed.length) throw new Error(`could not read ${failed.join(', ')}, and this runs only once`)
    if (!commits.length) throw new Error('there is nothing to catch up on')
    await deps.remember(commits)

    const slogans = turns - Math.floor(turns / 3)
    for (let turn = 0, used = 0; turn < turns; turn++) {
      const plain = turn % 3 === 2
      const group = plain ? [] : commits.slice(Math.floor((used * commits.length) / slogans), Math.floor(((used + 1) * commits.length) / slogans))
      if (!plain) used++
      const kinds: Move['kind'][] = group.length ? ['slogan'] : state.basket.tinsel > 0 ? ['row', 'tinsel'] : ['row']
      state = apply(state, await decide(deps, state, 'none', group, kinds, true))
      console.log(`${turn + 1} of ${turns}`)
    }
    save(deps.dir, { ...state, since: commits.at(-1)!.at, seenIds: commits.map(source => source.id) })
    return state.entries
  })
  if (!entries) throw new Error('another run is busy')
  return entries
}
