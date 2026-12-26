import { connectors } from '../config.js'
import { knit } from '../sweater/stitches.js'
import { toSvg } from '../sweater/svg.js'
import type { State } from '../types.js'
import { github } from './github.js'
import { memory } from './memory.js'
import { nana } from './nana.js'
import { updatePullRequest } from './pull-request.js'
import { catchUp, wakeUp, type Deps } from './run.js'
import { load, save } from './store.js'

const README_ROWS = 160
const urls = connectors()
const hub = github(urls.github)
const dir = process.env.NANA_DIR ?? 'data'

const publish = (state: State) => {
  const tag = state.entries.findLast(entry => 'lines' in entry.move)?.source
  return updatePullRequest(hub, state, toSvg(knit(state.entries), { tag, maxRows: README_ROWS }))
}
const deps: Deps = {
  dir, publish, now: () => new Date(),
  readSeen: hub.readSeen, ...memory(urls.pinecone, process.env.NANA_NAMESPACE ?? 'commits'), ...nana(urls.claude),
}

const command = process.argv[2]
if (command === 'wake') {
  const entry = await wakeUp(deps)
  console.log(entry ? JSON.stringify(entry) : 'Nana is already busy.')
} else if (command === 'catch-up') {
  for (const entry of await catchUp(deps, '2026-12-12T00:00:00Z', 18)) console.log(JSON.stringify(entry))
} else if (command === 'publish') {
  const state = load(dir)
  if (!state?.entries.length) throw new Error('there is no sweater to publish yet')
  save(dir, { ...state, pr: await publish(state) })
} else {
  console.error('Use: wake, catch-up or publish')
  process.exitCode = 2
}
