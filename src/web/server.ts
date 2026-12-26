import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { load, toPublic } from '../agent/store.js'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
}

/** The file inside the folder that this address means, or undefined when it points anywhere else. */
function fileFor(url: string, pages: string): string | undefined {
  try {
    const path = decodeURIComponent(url.split('?')[0]!)
    if (/[\0\\]/.test(path)) return undefined
    const file = resolve(join(pages, path === '/' ? 'index.html' : path))
    return file.startsWith(resolve(pages) + sep) ? file : undefined
  } catch {
    return undefined
  }
}

export function site(dir: string, pages: string): Server {
  return createServer(async (request, response) => {
    const send = (status: number, type = 'text/plain; charset=utf-8', body: string | Buffer = '') =>
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' })
        .end(request.method === 'HEAD' ? undefined : body)
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, undefined, 'This page is read-only.')
      if (request.url?.split('?')[0] === '/state.json') {
        const state = load(dir)
        return state ? send(200, TYPES['.json'], JSON.stringify(toPublic(state))) : send(404, undefined, 'Nana is still finding her needles.')
      }
      const file = fileFor(request.url ?? '/', pages)
      const type = file && TYPES[extname(file)]
      if (!type) return send(404, undefined, 'Not here.')
      return send(200, type, await readFile(file))
    } catch (error) {
      const missing = ['ENOENT', 'ENOTDIR', 'EISDIR'].includes((error as NodeJS.ErrnoException).code ?? '')
      if (!missing) console.error(error)
      return send(missing ? 404 : 500, undefined, missing ? 'Not here.' : 'Something went wrong.')
    }
  })
}
