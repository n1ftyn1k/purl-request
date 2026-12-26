import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { emptyState, save, toPublic } from '../agent/store.js'
import { site } from './server.js'

async function start() {
  const root = mkdtempSync(join(tmpdir(), 'site-'))
  const dir = join(root, 'data')
  const pages = join(root, 'public')
  mkdirSync(pages)
  writeFileSync(join(pages, 'index.html'), '<h1>Nana</h1>')
  writeFileSync(join(pages, 'page.js'), 'export {}')
  writeFileSync(join(root, 'nana.conf'), 'private')
  const server = site(dir, pages)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => { server.closeAllConnections(); server.close() })
  const { port } = server.address() as AddressInfo
  // fetch() tidies ".." away before sending it, so paths go out raw.
  const get = (path: string, method = 'GET') => new Promise<{ status: number; type?: string; body: string }>((resolve, reject) => {
    request({ port, path, method }, response => {
      let body = ''
      response.on('data', chunk => (body += chunk)).on('end', () => resolve({ status: response.statusCode!, type: response.headers['content-type'], body }))
    }).on('error', reject).end()
  })
  return { get, dir }
}

test('serves the page and its files with the right types', async () => {
  const { get } = await start()
  expect(await get('/')).toEqual({ status: 200, type: 'text/html; charset=utf-8', body: '<h1>Nana</h1>' })
  expect(await get('/page.js?v=1')).toMatchObject({ status: 200, type: 'text/javascript; charset=utf-8' })
  expect(await get('/missing.js')).toMatchObject({ status: 404 })
})

test('is read-only', async () => {
  const { get } = await start()
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) expect((await get('/', method)).status).toBe(405)
  expect(await get('/', 'HEAD')).toMatchObject({ status: 200, body: '' })
})

test.each(['/../nana.conf', '/..%2fnana.conf', '/%2e%2e/nana.conf', '/..%5cnana.conf', '//etc/passwd', '/%00', '/%'])('never leaves its folder: %s', async path => {
  const { get } = await start()
  const { status, body } = await get(path)
  expect([400, 404]).toContain(status)
  expect(body).not.toContain('private')
})

test('gives out only the public part of the sweater', async () => {
  const { get, dir } = await start()
  expect((await get('/state.json')).status).toBe(404)
  const state = { ...emptyState(new Date(0)), seenIds: ['hidden'] }
  save(dir, state)
  const { status, type, body } = await get('/state.json')
  expect({ status, type }).toEqual({ status: 200, type: 'application/json; charset=utf-8' })
  expect(JSON.parse(body)).toEqual(toPublic(state))
  expect(body).not.toContain('hidden')
})
