export const OWNER = 'n1ftyn1k'
export const PROFILE_REPO = 'n1ftyn1k'
export const READ_REPOS = ['oncall-voice-agent', 'house-notes', 'dhan-gateway', 'purl-request'] as const
export const CODE_URL = `https://github.com/${OWNER}/purl-request`
export const PAGE_URL = `https://${OWNER}.github.io/purl-request/`
export const MODEL = 'claude-opus-5-6'

export interface Connectors {
  github: string
  claude: string
  pinecone: string
}

/** Each connector's address holds its connection id, so it comes from the environment and never the repo. */
export function connectors(env: Record<string, string | undefined> = process.env): Connectors {
  const need = (name: string) => {
    const value = env[name]
    if (!value) throw new Error(`${name} is not set`)
    return value.replace(/\/+$/, '')
  }
  return { github: need('GITHUB_URL'), claude: need('CLAUDE_URL'), pinecone: need('PINECONE_URL') }
}
