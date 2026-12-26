import { describe, expect, test } from 'vitest'
import type { Entry, PrStatus, State } from '../types.js'
import { describePullRequest, replaceBlock, updatePullRequest } from './pull-request.js'
import { emptyState, toPublic } from './store.js'

const source = { repo: 'house-notes', id: 'abc', text: 'fix: thanks @someone, fixes #31 `now` <img src=x>', url: 'https://github.com/n1ftyn1k/house-notes/commit/abc', at: '' }
const slogan: Entry = { id: '1', at: '', move: { kind: 'slogan', lines: ['HE IS SLIM', 'ENOUGH.', 'FEED HIM.'], yarn: 'cream', on: 'holly' }, remark: 'Soup is on.', source, catchUp: false }
const plain: Entry = { id: '2', at: '', move: { kind: 'row', yarn: 'pink', pattern: 'plain' }, remark: 'I dropped my glasses.', catchUp: false }
const state = (entries: Entry[], over: Partial<State> = {}): State => ({ ...emptyState(new Date(0)), entries, ...over })

describe('replaceBlock', () => {
  const mine = '# Me\n\nHello.\n'
  test('adds the block at the end when there is none', () => {
    expect(replaceBlock(mine, 'NEW')).toBe('# Me\n\nHello.\n\n<!-- nana:start -->\nNEW\n<!-- nana:end -->\n')
  })
  test('changes only what is between the markers', () => {
    const before = `above\n<!-- nana:start -->\nOLD\n<!-- nana:end -->\nbelow $& $1\n`
    expect(replaceBlock(before, "NEW $& $'")).toBe(`above\n<!-- nana:start -->\nNEW $& $'\n<!-- nana:end -->\nbelow $& $1\n`)
  })
  test('does nothing the second time', () => {
    const once = replaceBlock(mine, 'NEW')
    expect(replaceBlock(once, 'NEW')).toBe(once)
  })
})

describe('describePullRequest', () => {
  test('the title is her latest line and the body shows the sweater, the commit and that she is an AI', () => {
    const { title, body } = describePullRequest(state([slogan, plain]), 'sha1')
    expect(title).toBe('HE IS SLIM ENOUGH. FEED HIM.')
    expect(body).toContain('https://raw.githubusercontent.com/n1ftyn1k/n1ftyn1k/sha1/nana/sweater.svg')
    expect(body).toMatch(/AI agent/)
    expect(body).toContain(source.url)
  })
  test('commit text stays inside a code span, so it mentions nobody and links nothing', () => {
    const { title, body } = describePullRequest(state([slogan]), 'sha1')
    expect(body).toContain("`fix: thanks @someone, fixes #31 'now' <img src=x>`")
    expect(body.replace(/`[^`]*`/g, '')).not.toMatch(/@someone|#31|src=x/)
    expect(title).not.toMatch(/[@#`<]/)
  })
  test('the remark belongs to the words above it, not to a later decorative row', () => {
    const { body } = describePullRequest(state([slogan, plain]), 'abc')
    expect(body).toContain('> Soup is on.')
    expect(body).not.toContain('I dropped my glasses.')
  })
  test('after a merge the new one says thank you instead of repeating the last joke', () => {
    const thanks: Entry = { id: '3', at: '', move: { kind: 'thanks' }, remark: 'He wore it!', catchUp: false }
    for (const entries of [[slogan, thanks], [slogan, thanks, plain]]) {
      const { title, body } = describePullRequest(state(entries), 'abc')
      expect(title).toBe('You wore it! So I made it longer')
      expect(body).toContain('> He wore it!')
      expect(body).not.toContain('Soup is on.')
      expect(body).not.toContain('You wrote')
    }
    expect(describePullRequest(state([thanks, slogan]), 'abc').title).toBe('HE IS SLIM ENOUGH. FEED HIM.')
  })
  test('works before she has knitted any words', () => {
    expect(describePullRequest(state([plain]), 'sha1').title).toBe('I dropped my glasses.')
  })
})

describe('updatePullRequest', () => {
  function fake(open?: { number: number; openedAt: string }, status: PrStatus = 'none') {
    const calls: string[] = []
    const commits: Record<string, Record<string, string>> = {}
    return {
      calls, commits,
      github: {
        readReadme: async () => ({ text: '# Me\n', main: 'main-1' }),
        statusOf: async () => status,
        commitToBranch: async (branch: string, files: Record<string, string>, _message: string, main?: string) => { calls.push(`commit ${branch}${main ? ` on ${main}` : ''}`); commits[branch] = files; return 'sha1' },
        findPullRequest: async () => open,
        openPullRequest: async () => { calls.push('open'); return { number: 8, openedAt: 'now' } },
        updatePullRequestText: async (number: number) => { calls.push(`update ${number}`) },
      },
    }
  }
  test('opens one, then writes the diary with its address', async () => {
    const { github, calls, commits } = fake()
    const pr = await updatePullRequest(github, state([slogan]), '<svg/>')
    expect(pr).toEqual({ number: 8, openedAt: 'now', reacted: false })
    expect(calls).toEqual(['commit nana/sweater on main-1', 'open', 'commit nana/diary'])
    expect(Object.keys(commits['nana/sweater']!)).toEqual(['README.md', 'nana/sweater.svg'])
    expect(commits['nana/sweater']!['README.md']).toContain('# Me\n')
    expect(JSON.parse(commits['nana/diary']!['state.json']!)).toEqual(toPublic(state([slogan], { pr })))
  })
  test('updates the open one, even when her notes about it were lost', async () => {
    const { github, calls } = fake({ number: 5, openedAt: 'then' })
    expect(await updatePullRequest(github, state([slogan]), '<svg/>')).toEqual({ number: 5, openedAt: 'then', reacted: false })
    expect(calls).toEqual(['commit nana/sweater on main-1', 'update 5', 'commit nana/diary'])
  })
  test('a merge she has not thanked him for yet is not forgotten', async () => {
    const { github, calls } = fake(undefined, 'merged')
    const pr = { number: 5, openedAt: 'then', reacted: false }
    expect(await updatePullRequest(github, state([slogan], { pr }), '<svg/>')).toEqual(pr)
    expect(calls).toEqual(['commit nana/sweater on main-1', 'commit nana/diary'])
  })
  test('opens a new one after he closed the last without merging', async () => {
    const { github, calls } = fake(undefined, 'closed')
    await updatePullRequest(github, state([slogan], { pr: { number: 5, openedAt: 'then', reacted: false } }), '<svg/>')
    expect(calls).toContain('open')
  })
  test('opens a new one after the last was merged or closed', async () => {
    const { github, calls } = fake()
    const pr = await updatePullRequest(github, state([slogan], { pr: { number: 5, openedAt: 'then', reacted: true } }), '<svg/>')
    expect(pr).toEqual({ number: 8, openedAt: 'now', reacted: false })
    expect(calls).toContain('open')
  })
})
