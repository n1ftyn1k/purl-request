import { CODE_URL, OWNER, PAGE_URL, PROFILE_REPO } from '../config.js'
import type { Entry, State } from '../types.js'
import type { GitHub } from './github.js'
import { toPublic } from './store.js'

const START = '<!-- nana:start -->'
const END = '<!-- nana:end -->'

/** Everything outside the two markers belongs to Nikhil and stays as it is. */
export function replaceBlock(readme: string, block: string): string {
  const inside = `${START}\n${block}\n${END}`
  const start = readme.indexOf(START)
  const end = readme.indexOf(END, start)
  if (start < 0 || end < 0) return `${readme.trimEnd()}\n\n${inside}\n`
  return readme.slice(0, start) + inside + readme.slice(end + END.length)
}

const words = (entry: Entry | undefined) => (entry && 'lines' in entry.move ? entry.move.lines.join(' ') : undefined)
const lastWords = (state: State) => state.entries.findLast(entry => 'lines' in entry.move)
/** In a code span GitHub makes no mentions, issue links or HTML out of a commit message. */
const code = (text: string) => `\`${text.replace(/`/g, "'")}\``

export function describePullRequest(state: State, sha: string): { title: string; body: string } {
  const latest = state.entries.findLast(({ move }) => 'lines' in move || move.kind === 'thanks') ?? state.entries.at(-1)
  const thanks = latest?.move.kind === 'thanks'
  const source = latest?.source
  const said = words(latest)
  const image = `https://raw.githubusercontent.com/${OWNER}/${PROFILE_REPO}/${sha}/nana/sweater.svg`
  const body = [
    `<a href="${PAGE_URL}"><img src="${image}" width="720" alt="The sweater so far"></a>`,
    source && `**You wrote:** ${code(source.text)} ([commit](${source.url}))`,
    said && `**I knitted:** ${said}`,
    `> ${latest?.remark ?? 'It is not finished.'}`,
    'I made this for you. Merge it and wear it on your profile.',
    `<sub>Nana is an AI agent. She reads public commits, knits what she makes of them, and keeps this one pull request open by herself. She can't merge it. [See the whole sweater](${PAGE_URL}) or [read her pattern](${CODE_URL}).</sub>`,
  ]
  return { title: thanks ? 'You wore it! So I made it longer' : said ?? latest?.remark ?? 'I made you a sweater', body: body.filter(Boolean).join('\n\n') }
}

type Writer = Pick<GitHub, 'readReadme' | 'statusOf' | 'commitToBranch' | 'findPullRequest' | 'openPullRequest' | 'updatePullRequestText'>

export async function updatePullRequest(github: Writer, state: State, svg: string): Promise<NonNullable<State['pr']>> {
  const alt = words(lastWords(state)) ?? 'nothing yet'
  const block = `<a href="${PAGE_URL}"><img src="nana/sweater.svg" width="100%" alt="An ugly sweater that says: ${alt}"></a>\n\n` +
    `<sub>Knitted by [Nana](${PAGE_URL}), an AI agent who reads my commits and misunderstands them.</sub>`
  const { text, main } = await github.readReadme()
  const sha = await github.commitToBranch('nana/sweater', {
    'README.md': replaceBlock(text, block), 'nana/sweater.svg': svg,
  }, `feat: knit row ${state.entries.length}`, main)

  const { title, body } = describePullRequest(state, sha)
  const open = await github.findPullRequest()
  if (open) await github.updatePullRequestText(open.number, title, body)
  // He merged and she hasn't said thank you yet: keep hold of that one, and open the next after the thanks.
  const unthanked = !open && state.pr && !state.pr.reacted && (await github.statusOf(state.pr)) === 'merged'
  const pr = unthanked ? state.pr! : { ...(open ?? (await github.openPullRequest(title, body))), reacted: false }
  await github.commitToBranch('nana/diary', { 'state.json': JSON.stringify(toPublic({ ...state, pr })) }, `chore: write the diary, row ${state.entries.length}`)
  return pr
}
