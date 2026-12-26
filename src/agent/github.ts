import { OWNER, PROFILE_REPO, READ_REPOS } from '../config.js'
import type { PrStatus, Seen, Source, State } from '../types.js'

const PROFILE = `/repos/${OWNER}/${PROFILE_REPO}`
const SWEATER = 'nana/sweater'
/** Everything she may write, and where. */
const FILES = {
  [SWEATER]: ['README.md', 'nana/sweater.svg'],
  'nana/diary': ['state.json'],
} as const
export type Branch = keyof typeof FILES

interface Commit { sha: string; html_url: string; author: { type?: string } | null; commit: { message: string; committer: { date: string } } }
interface Pull { number: number; state: 'open' | 'closed'; merged_at: string | null; created_at: string; head: { ref: string } }

const EMAIL = /<?[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}>?/gi

class GitHubError extends Error {
  constructor(readonly status: number, what: string) {
    super(`GitHub answered ${status} to ${what}`)
  }
}

export type GitHub = ReturnType<typeof github>

export function github(base: string) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(base + path, {
      method,
      headers: { accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'purl-request' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new GitHubError(response.status, `${method} ${path}`)
    return (await response.json()) as T
  }

  async function commitsOf(repo: string, since: string): Promise<Source[]> {
    const commits = await call<Commit[]>('GET', `/repos/${OWNER}/${repo}/commits?since=${encodeURIComponent(since)}&per_page=100`)
    return commits.filter(({ author }) => author?.type !== 'Bot').map(({ sha, html_url, commit }) => ({
      repo, id: sha, url: html_url, at: commit.committer.date,
      text: commit.message.split('\n')[0]!.replace(EMAIL, '').replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '').trim(),
    }))
  }

  const mainSha = async () => (await call<{ object: { sha: string } }>('GET', `${PROFILE}/git/ref/heads/main`)).object.sha

  async function statusOf(pr: State['pr']): Promise<PrStatus> {
    if (!pr) return 'none'
    const pull = await call<Pull>('GET', `${PROFILE}/pulls/${pr.number}`)
    return pull.merged_at ? 'merged' : pull.state
  }

  return {
    statusOf,

    async readSeen(state: State): Promise<Seen> {
      const [pr, ...repos] = await Promise.all([
        statusOf(state.pr),
        ...READ_REPOS.map(repo => commitsOf(repo, state.since).catch((error: Error) => error)),
      ])
      const read = repos.filter(result => Array.isArray(result))
      // With no repo readable, "nothing new" would be a lie, and she would knit a guilt row about it.
      if (!read.length) throw repos[0]
      const seen = new Set(state.seenIds)
      const commits = read.flat().filter(commit => !seen.has(commit.id)).sort((a, b) => a.at.localeCompare(b.at))
      const failed = READ_REPOS.filter((_, i) => !Array.isArray(repos[i]))
      if (failed.length) console.warn(`She could not read ${failed.join(', ')}`)
      return { commits, pr, failed }
    },

    /** Also says which main it came from, so the change can be built on that same main. */
    async readReadme(): Promise<{ text: string; main: string }> {
      const main = await mainSha()
      const { content } = await call<{ content: string }>('GET', `${PROFILE}/readme?ref=${main}`)
      return { text: Buffer.from(content, 'base64').toString('utf8'), main }
    },

    /** Leaves the branch as one commit on top of main, so it can always be merged cleanly. */
    async commitToBranch(branch: Branch, files: Record<string, string>, message: string, main?: string): Promise<string> {
      const allowed: readonly string[] = Object.hasOwn(FILES, branch) ? FILES[branch] : []
      const paths = Object.keys(files)
      if (!paths.length || !paths.every(path => allowed.includes(path))) throw new Error(`not allowed: ${branch} ${paths}`)

      const parent = main ?? (await mainSha())
      const { tree } = await call<{ tree: { sha: string } }>('GET', `${PROFILE}/git/commits/${parent}`)
      const exists = await call('GET', `${PROFILE}/git/ref/heads/${branch}`).then(() => true, (error: unknown) => {
        if (error instanceof GitHubError && error.status === 404) return false
        throw error
      })
      const next = await call<{ sha: string }>('POST', `${PROFILE}/git/trees`, {
        base_tree: tree.sha,
        tree: paths.map(path => ({ path, mode: '100644', type: 'blob', content: files[path] })),
      })
      const { sha } = await call<{ sha: string }>('POST', `${PROFILE}/git/commits`, { message, tree: next.sha, parents: [parent] })
      if (exists) await call('PATCH', `${PROFILE}/git/refs/heads/${branch}`, { sha, force: true })
      else await call('POST', `${PROFILE}/git/refs`, { ref: `refs/heads/${branch}`, sha })
      return sha
    },

    async findPullRequest(): Promise<{ number: number; openedAt: string } | undefined> {
      const [pull] = await call<Pull[]>('GET', `${PROFILE}/pulls?state=open&head=${OWNER}:${SWEATER}`)
      return pull && { number: pull.number, openedAt: pull.created_at }
    },

    async openPullRequest(title: string, body: string): Promise<{ number: number; openedAt: string }> {
      const pull = await call<Pull>('POST', `${PROFILE}/pulls`, { title, body, head: SWEATER, base: 'main' })
      return { number: pull.number, openedAt: pull.created_at }
    },

    async updatePullRequestText(number: number, title: string, body: string): Promise<void> {
      const pull = await call<Pull>('GET', `${PROFILE}/pulls/${number}`)
      if (pull.head.ref !== SWEATER || pull.state !== 'open') throw new Error(`pull request ${number} is not hers to change`)
      await call('PATCH', `${PROFILE}/pulls/${number}`, { title, body })
    },
  }
}
