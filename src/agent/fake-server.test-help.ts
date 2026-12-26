import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { onTestFinished } from 'vitest'

export interface Request { method: string; path: string; query: URLSearchParams; body: any; headers: Record<string, unknown> }
type Reply = { status?: number; body?: unknown; delay?: number }

/** A stand-in for a connector: answers over real HTTP and keeps every request it got. */
export async function fakeServer(answer: (request: Request) => Reply | undefined) {
  const requests: Request[] = []
  const server = createServer((req, res) => {
    let text = ''
    req.on('data', chunk => (text += chunk))
    req.on('end', () => {
      const url = new URL(req.url!, 'http://fake')
      const request = { method: req.method!, path: url.pathname, query: url.searchParams, body: text ? JSON.parse(text) : undefined, headers: req.headers }
      requests.push(request)
      const { status = 200, body = {}, delay = 0 } = answer(request) ?? { status: 404, body: { message: 'Not Found' } }
      setTimeout(() => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body)), delay)
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => { server.closeAllConnections(); server.close() })
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests }
}
