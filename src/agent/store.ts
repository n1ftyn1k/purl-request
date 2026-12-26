import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OWNER, PROFILE_REPO } from '../config.js'
import { newBasket } from '../rules/rules.js'
import type { PublicState, State } from '../types.js'

export const emptyState = (now: Date): State => ({
  version: 1, basket: newBasket(), entries: [], seenIds: [], pending: [], since: now.toISOString(),
})

export function load(dir: string): State | undefined {
  try {
    return JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as State
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/** Renaming is all or nothing, so a crash can't leave half a sweater. */
export function save(dir: string, state: State): void {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'state.json')
  writeFileSync(`${file}.new`, JSON.stringify(state, null, 1))
  renameSync(`${file}.new`, file)
}

export const toPublic = ({ basket, entries, pr }: State): PublicState => ({
  basket, entries, ...(pr && { prUrl: `https://github.com/${OWNER}/${PROFILE_REPO}/pull/${pr.number}` }),
})
