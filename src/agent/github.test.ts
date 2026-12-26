import { describe, expect, test } from 'vitest'
import { newBasket } from '../rules/rules.js'
import type { State } from '../types.js'
import { fakeServer, type Request } from './fake-server.test-help.js'
import { github } from './github.js'

const state = (over: Partial<State> = {}): State => ({
  version: 1, basket: newBasket(), entries: [], seenIds: [], pending: [], since: '2026-12-12T00:00:00Z', ...over,
})
const commit = (sha: string, message: string, date = '2026-12-20T10:00:00Z') => ({
  sha, html_url: `https://github.com/n1ftyn1k/x/commit/${sha}`,
  commit: { message, author: { name: 'Secret Name', email: 'secret@example.com', date }, committer: { name: 'Secret Name', email: 'secret@example.com', date } },
  author: { login: 'secret-login' },
})
const PROFILE = '/repos/n1ftyn1k/n1ftyn1k'

/** Enough of GitHub to commit to a branch and keep a pull request. */
const profile = (branches: Record<string, string>, pulls: any[] = []) => ({ method, path, body }: Request) => {
  if (path === `${PROFILE}/readme`) return { body: { content: Buffer.from('# Hello ❄\n').toString('base64') } }
  if (method === 'GET' && path.startsWith(`${PROFILE}/git/ref/heads/`)) {
    const sha = branches[path.slice(`${PROFILE}/git/ref/heads/`.length)]
    return sha ? { body: { object: { sha } } } : undefined
  }
  if (method === 'GET' && path.startsWith(`${PROFILE}/git/commits/`)) return { body: { tree: { sha: 'main-tree' } } }
  if (path === `${PROFILE}/git/trees`) return { status: 201, body: { sha: 'new-tree' } }
  if (path === `${PROFILE}/git/commits`) return { status: 201, body: { sha: 'new-commit' } }
  if (path === `${PROFILE}/git/refs`) return { status: 201, body: {} }
  if (method === 'PATCH' && path.startsWith(`${PROFILE}/git/refs/heads/`)) return { body: {} }
  if (method === 'GET' && path === `${PROFILE}/pulls`) return { body: pulls.filter(p => p.state === 'open') }
  if (method === 'POST' && path === `${PROFILE}/pulls`) return { status: 201, body: { number: 7, created_at: '2026-12-26T09:00:00Z' } }
  const pull = pulls.find(p => path === `${PROFILE}/pulls/${p.number}`)
  return pull && { body: pull }
}
const pull = (over: object = {}) => ({ number: 7, state: 'open', merged_at: null, created_at: '2026-12-26T09:00:00Z', head: { ref: 'nana/sweater' }, ...over })

describe('readSeen', () => {
  test('reads the four listed repos and keeps only the first line of each message', async () => {
    const fake = await fakeServer(({ path }) => ({ body: path.includes('house-notes') ? [commit('a1', 'fix: one\n\nCo-written with secret@example.com')] : [] }))
    const seen = await github(fake.url).readSeen(state())
    expect(fake.requests.map(r => r.path).sort()).toEqual(
      ['dhan-gateway', 'house-notes', 'oncall-voice-agent', 'purl-request'].map(r => `/repos/n1ftyn1k/${r}/commits`))
    expect(fake.requests[0]!.query.get('since')).toBe('2026-12-12T00:00:00Z')
    expect(seen).toEqual({ pr: 'none', failed: [], commits: [{ repo: 'house-notes', id: 'a1', text: 'fix: one', url: 'https://github.com/n1ftyn1k/x/commit/a1', at: '2026-12-20T10:00:00Z' }] })
    expect(JSON.stringify(seen)).not.toMatch(/secret/i)
  })
  test('leaves out commits a bot wrote, because he did not write them', async () => {
    const bot = { ...commit('b1', 'chore(deps): bump python'), author: { login: 'dependabot[bot]', type: 'Bot' } }
    const unknown = { ...commit('u1', 'fix: mine'), author: null }
    const fake = await fakeServer(({ path }) => ({ body: path.includes('dhan') ? [bot, unknown] : [] }))
    expect((await github(fake.url).readSeen(state())).commits.map(c => c.id)).toEqual(['u1'])
  })
  test('takes email addresses out of a commit but leaves package versions', async () => {
    const fake = await fakeServer(({ path }) => ({ body: path.includes('dhan') ? [commit('a1', 'fix: ask Jo <jo.b@mail.example.com> about pkg@1.2.3')] : [] }))
    expect((await github(fake.url).readSeen(state())).commits[0]!.text).toBe('fix: ask Jo about pkg@1.2.3')
  })
  test('takes out control characters, which would break the picture', async () => {
    const fake = await fakeServer(({ path }) => ({ body: path.includes('dhan') ? [commit('a1', 'fix: a \x1bred\x07 one\tand two')] : [] }))
    expect((await github(fake.url).readSeen(state())).commits[0]!.text).toBe('fix: a red one and two')
  })
  test('drops commits she has already seen and lists the oldest first', async () => {
    const fake = await fakeServer(({ path }) => ({
      body: path.includes('house-notes') ? [commit('new', 'b', '2026-12-22T00:00:00Z'), commit('old', 'a')]
        : path.includes('dhan') ? [commit('middle', 'c', '2026-12-21T00:00:00Z')] : [],
    }))
    const { commits } = await github(fake.url).readSeen(state({ seenIds: ['old'] }))
    expect(commits.map(c => c.id)).toEqual(['middle', 'new'])
  })
  test('one repo failing does not lose the others, but all failing is an error', async () => {
    const one = await fakeServer(({ path }) => (path.includes('dhan') ? { status: 500 } : { body: path.includes('house') ? [commit('a1', 'a')] : [] }))
    expect(await github(one.url).readSeen(state())).toMatchObject({ commits: [{ id: 'a1' }], failed: ['dhan-gateway'] })
    const all = await fakeServer(() => ({ status: 500 }))
    await expect(github(all.url).readSeen(state())).rejects.toThrow()
  })
  test.each([
    [pull(), 'open'], [pull({ state: 'closed' }), 'closed'], [pull({ state: 'closed', merged_at: '2026-12-26T10:00:00Z' }), 'merged'],
  ])('knows what became of her pull request', async (p, expected) => {
    const answer = profile({}, [p])
    const fake = await fakeServer(request => (request.path.endsWith('/n1ftyn1k/pulls/7') ? answer(request) : { body: [] }))
    const seen = await github(fake.url).readSeen(state({ pr: { number: 7, openedAt: '', reacted: false } }))
    expect(seen.pr).toBe(expected)
  })
})

describe('writing', () => {
  test('builds on the main she was given, so an edit made in the meantime is never undone', async () => {
    const fake = await fakeServer(profile({ main: 'newer' }))
    await github(fake.url).commitToBranch('nana/sweater', { 'README.md': 'x' }, 'knit', 'main-sha')
    expect(fake.requests.find(r => r.path.endsWith('/git/commits') && r.method === 'POST')!.body.parents).toEqual(['main-sha'])
  })
  test('a new branch is one commit on top of main', async () => {
    const fake = await fakeServer(profile({ main: 'main-sha' }))
    const sha = await github(fake.url).commitToBranch('nana/sweater', { 'README.md': 'x', 'nana/sweater.svg': '<svg/>' }, 'knit: a sweater')
    expect(sha).toBe('new-commit')
    const writes = fake.requests.filter(r => r.method !== 'GET')
    expect(writes.map(r => `${r.method} ${r.path.replace(PROFILE, '')}`)).toEqual(['POST /git/trees', 'POST /git/commits', 'POST /git/refs'])
    expect(writes[0]!.body).toMatchObject({ base_tree: 'main-tree', tree: [{ path: 'README.md' }, { path: 'nana/sweater.svg' }] })
    expect(writes[1]!.body).toEqual({ message: 'knit: a sweater', tree: 'new-tree', parents: ['main-sha'] })
    expect(writes[2]!.body).toEqual({ ref: 'refs/heads/nana/sweater', sha: 'new-commit' })
  })
  test('an existing branch is moved to a fresh commit on main, so it never falls behind', async () => {
    const fake = await fakeServer(profile({ main: 'main-sha', 'nana/diary': 'old' }))
    await github(fake.url).commitToBranch('nana/diary', { 'state.json': '{}' }, 'diary')
    const last = fake.requests.at(-1)!
    expect(`${last.method} ${last.path}`).toBe(`PATCH ${PROFILE}/git/refs/heads/nana/diary`)
    expect(last.body).toEqual({ sha: 'new-commit', force: true })
    expect(fake.requests.find(r => r.path.endsWith('/git/commits') && r.method === 'POST')!.body.parents).toEqual(['main-sha'])
  })
  test.each([
    ['main', { 'README.md': 'x' }], ['nana/other', { 'README.md': 'x' }], ['nana/../main', { 'README.md': 'x' }],
    ['nana/sweater', { 'state.json': '{}' }], ['nana/sweater', { '.github/workflows/x.yml': 'x' }], ['nana/sweater', {}],
    ['nana/diary', { 'README.md': 'x' }],
  ])('refuses to write to %s with %j', async (branch, files) => {
    const fake = await fakeServer(profile({ main: 'main-sha' }))
    await expect(github(fake.url).commitToBranch(branch as any, files as any, 'x')).rejects.toThrow(/not allowed/)
    expect(fake.requests).toHaveLength(0)
  })
  test('opens a pull request from her branch into main', async () => {
    const fake = await fakeServer(profile({}))
    expect(await github(fake.url).openPullRequest('Wear it.', 'body')).toEqual({ number: 7, openedAt: '2026-12-26T09:00:00Z' })
    expect(fake.requests[0]!.body).toEqual({ title: 'Wear it.', body: 'body', head: 'nana/sweater', base: 'main' })
  })
  test('changes only the title and text of her own open pull request', async () => {
    const fake = await fakeServer(profile({}, [pull()]))
    await github(fake.url).updatePullRequestText(7, 'New', 'text')
    expect(fake.requests.at(-1)).toMatchObject({ method: 'PATCH', path: `${PROFILE}/pulls/7`, body: { title: 'New', body: 'text' } })
  })
  test.each([[pull({ head: { ref: 'someone-else' } })], [pull({ state: 'closed' })]])('leaves any other pull request alone', async p => {
    const fake = await fakeServer(profile({}, [p]))
    await expect(github(fake.url).updatePullRequestText(7, 'New', 'text')).rejects.toThrow()
    expect(fake.requests.every(r => r.method === 'GET')).toBe(true)
  })
  test('never merges, and never writes outside the profile repo', async () => {
    const fake = await fakeServer(profile({ main: 'm', 'nana/sweater': 's' }, [pull()]))
    const nana = github(fake.url)
    await nana.commitToBranch('nana/sweater', { 'README.md': 'x' }, 'x')
    await nana.openPullRequest('t', 'b')
    await nana.updatePullRequestText(7, 't', 'b')
    for (const r of fake.requests.filter(r => r.method !== 'GET')) {
      expect(r.path.startsWith(`${PROFILE}/`)).toBe(true)
      expect(r.path).not.toMatch(/merge/)
      expect(r.body.ref ?? 'refs/heads/nana/').toMatch(/^refs\/heads\/nana\//)
    }
    expect(Object.keys(nana).sort()).toEqual(['commitToBranch', 'findPullRequest', 'openPullRequest', 'readReadme', 'readSeen', 'statusOf', 'updatePullRequestText'])
  })
  test('finds her open pull request and reads the README as text', async () => {
    const fake = await fakeServer(profile({ main: 'main-sha' }, [pull()]))
    expect(await github(fake.url).findPullRequest()).toEqual({ number: 7, openedAt: '2026-12-26T09:00:00Z' })
    expect(fake.requests[0]!.query.get('head')).toBe('n1ftyn1k:nana/sweater')
    expect(await github(fake.url).readReadme()).toEqual({ text: '# Hello ❄\n', main: 'main-sha' })
    expect(fake.requests.at(-1)!.query.get('ref')).toBe('main-sha')
    const none = await fakeServer(profile({}))
    expect(await github(none.url).findPullRequest()).toBeUndefined()
  })
})
