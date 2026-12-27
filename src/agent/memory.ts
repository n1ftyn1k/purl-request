import type { Source } from '../types.js'

/** How alike two commits must be before she mentions the older one. */
export const CLOSE = 0.3

interface Match { _id: string; _score: number; commit: string }

/** The date comes first, so a match can be compared with the commit it was found for. */
const key = (source: Source) => `${source.at}|${source.repo}|${source.id}`

export type Memory = ReturnType<typeof memory>

export function memory(base: string, namespace: string, timeout = 20_000) {
  async function ask<T>(action: 'search' | 'upsert', body: unknown): Promise<T> {
    const response = await fetch(`${base}/indexes/nana-memory/namespaces/${namespace}/documents/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-pinecone-api-version': '2026-10' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    })
    if (!response.ok) throw new Error(`Pinecone answered ${response.status}`)
    return (await response.json()) as T
  }

  /** After a quiet spell the connector's first call fails after 15 seconds, and the next one works. */
  const documents = <T>(action: 'search' | 'upsert', body: unknown): Promise<T> =>
    ask<T>(action, body).catch(() => ask<T>(action, body))

  return {
    async recall(source: Source): Promise<string | undefined> {
      try {
        const { matches } = await documents<{ matches: Match[] }>('search', {
          top_k: 20,
          score_by: [{ type: 'embed', fields: ['commit'], query: source.text }],
          include_fields: ['commit'],
        })
        const older = matches.filter(match => match._id < source.at && match._score >= CLOSE)
        return older.sort((a, b) => b._score - a._score)[0]?.commit
      } catch (error) {
        console.warn(`She can't remember: ${(error as Error).message}`)
        return undefined
      }
    },

    async remember(sources: Source[]): Promise<void> {
      if (!sources.length) return
      try {
        await documents('upsert', { documents: sources.map(source => ({ _id: key(source), commit: source.text })) })
      } catch (error) {
        console.warn(`She will forget these: ${(error as Error).message}`)
      }
    },
  }
}
