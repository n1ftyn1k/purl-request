import type { Source, Yarn } from '../types.js'
import { WIDTH } from './stitches.js'

const COLOR: Record<Yarn, string> = {
  holly: '#C8102E', pine: '#0B6B3A', cream: '#F6EEDC', pink: '#FF2E93', lime: '#B6FF00', tinsel: '#E3B023',
}
export const PX = 6
export const CANVAS = 1000
const BODY = WIDTH * PX
const LEFT = (CANVAS - BODY) / 2
const RIGHT = LEFT + BODY
export const CHEST = 200
const HEM = 48
const SHORTEST = 64
const SLEEVE = { reach: 150, length: 440, cuff: 48 }

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** One path for each color, made of horizontal runs measured in stitches. */
function runs(rows: Yarn[][]): string {
  const paths = new Map<Yarn, string>()
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const yarn = row[x]!
      let end = x + 1
      while (row[end] === yarn) end++
      paths.set(yarn, `${paths.get(yarn) ?? ''}M${x} ${y}h${end - x}v1h-${end - x}z`)
      x = end
    }
  })
  return [...paths].map(([yarn, d]) => `<path fill="${COLOR[yarn]}" d="${d}"/>`).join('')
}

function main(row: Yarn[] | undefined): Yarn {
  const count = new Map<Yarn, number>()
  for (const yarn of row ?? []) count.set(yarn, (count.get(yarn) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'holly'
}

/** Drawn as a left sleeve hanging from the shoulder; the right one is its mirror image. */
function sleeve(side: 'left' | 'right', rows: Yarn[][], trim: Yarn): string {
  const { reach, length, cuff } = SLEEVE
  const band = `x="${-reach}" width="${reach * 2}"`
  const stripes = Array.from({ length: 18 }, (_, i) =>
    `<rect ${band} y="${i * 24}" height="25" fill="${COLOR[i < 3 ? trim : main(rows[((i - 3) * 4 + 1) % rows.length])]}"/>`).join('')
  const end = `x="-58" y="${length - 8}" width="116" height="${cuff}" rx="8"`
  const mirror = side === 'right' ? `translate(${CANVAS} 0) scale(-1 1) ` : ''
  return `<g id="sleeve-${side}" transform="${mirror}translate(${LEFT - 15} 90) rotate(13.6)"><g clip-path="url(#arm)">` +
    `<rect ${band} y="-60" height="61" fill="${COLOR[trim]}"/>${stripes}` +
    `<rect ${band} y="-60" height="${length + 60}" fill="url(#knit)"/><rect x="-72" y="-60" width="144" height="${length + 60}" fill="url(#round)"/></g>` +
    `<rect ${end} fill="${COLOR[trim]}"/><rect ${end} fill="url(#rib)"/></g>`
}

function lights(): string {
  const bulbs = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10
    const x = LEFT + 24 + t * (BODY - 48)
    const y = 128 + 46 * 4 * t * (1 - t)
    const color = (['tinsel', 'pink', 'lime', 'cream'] as const)[i % 4]!
    return `<ellipse class="light${i % 2 ? ' late' : ''}" cx="${x.toFixed(1)}" cy="${(y + 11).toFixed(1)}" rx="7" ry="10" fill="${COLOR[color]}"/>` +
      `<rect x="${(x - 4).toFixed(1)}" y="${(y - 3).toFixed(1)}" width="8" height="6" rx="1.5" fill="#143d28"/>`
  }).join('')
  return `<path d="M${LEFT + 24} 128Q${CANVAS / 2} 220 ${RIGHT - 24} 128" fill="none" stroke="#143d28" stroke-width="3"/>${bulbs}`
}

function wrap(text: string, width: number, most: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).flatMap(w => w.match(new RegExp(`.{1,${width}}`, 'gu')) ?? [])) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  if (lines.length <= most) return lines
  return [...lines.slice(0, most - 1), `${lines[most - 1]!.slice(0, width - 1).trimEnd()}…`]
}

function paperTag(tag: Source): string {
  const lines = wrap(tag.text, 21, 5)
  const height = 62 + lines.length * 21
  const text = lines.map((line, i) => `<text x="16" y="${64 + i * 21}">${escape(line)}</text>`).join('')
  return `<g id="tag"><path d="M${RIGHT - 22} 188Q${RIGHT + 14} 206 ${RIGHT + 5} 254" fill="none" stroke="#6b4b2a" stroke-width="2.5"/>` +
    `<g transform="translate(${RIGHT - 8} 240) rotate(3)" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="15" fill="#2b2118">` +
    `<rect x="3" y="5" width="212" height="${height}" rx="6" fill="#000" fill-opacity=".25"/>` +
    `<rect width="212" height="${height}" rx="6" fill="#FFF9E8" stroke="#6b4b2a" stroke-width="1.5"/>` +
    `<circle cx="14" cy="14" r="5" fill="#6b4b2a"/>` +
    `<text x="28" y="34" font-size="13" font-weight="700" fill="#C8102E">${escape(tag.repo)}</text>${text}</g></g>`
}

export function toSvg(rows: Yarn[][], { tag, maxRows = Infinity }: { tag?: Source; maxRows?: number } = {}): string {
  const shown = rows.slice(0, maxRows)
  const body = [...shown]
  // A new sweater still needs a body, so the first rows sit on plain, tasteful wool.
  while (body.length < SHORTEST) body.push(Array<Yarn>(WIDTH).fill(Math.floor(body.length / 6) % 2 ? 'cream' : 'holly'))
  const trim = main(body[1]) === 'pine' ? 'holly' : 'pine'
  const bottom = CHEST + body.length * PX
  const yoke = `M${CANVAS / 2 - 104} 44Q${LEFT + 60} 62 ${LEFT} 96V${CHEST}H${RIGHT}V96Q${RIGHT - 60} 62 ${CANVAS / 2 + 104} 44Q${CANVAS / 2} 118 ${CANVAS / 2 - 104} 44Z`
  const collar = `M${CANVAS / 2 - 112} 44Q${CANVAS / 2} 128 ${CANVAS / 2 + 112} 44L${CANVAS / 2 + 92} 14Q${CANVAS / 2} 82 ${CANVAS / 2 - 92} 14Z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${bottom + HEM + 16}" role="img" aria-label="An ugly hand-knitted sweater" data-rows="${shown.length}">` +
    `<style>.light{animation: blink 1.6s steps(1) infinite}.late{animation-delay:.8s}@keyframes blink{50%{fill:#5b4a3a}}` +
    `@media (prefers-reduced-motion: reduce){.light{animation: none}}</style><defs>` +
    `<pattern id="knit" width="${PX}" height="${PX}" patternUnits="userSpaceOnUse"><path d="M0 0L3 3L6 0M3 3V6M0 0V3M6 0V3" fill="none" stroke="#000" stroke-opacity=".3" stroke-width=".9"/><path d="M1.2 2.4L2.4 3.8M4.8 2.4L3.6 3.8" stroke="#fff" stroke-opacity=".28" stroke-width=".8"/></pattern>` +
    `<pattern id="rib" width="12" height="${PX}" patternUnits="userSpaceOnUse"><rect width="4" height="${PX}" fill="#000" fill-opacity=".32"/><path d="M4 0L8 4L12 0" fill="none" stroke="#000" stroke-opacity=".28"/></pattern>` +
    `<linearGradient id="round"><stop offset="0" stop-opacity=".34"/><stop offset=".05" stop-opacity="0"/><stop offset=".95" stop-opacity="0"/><stop offset="1" stop-opacity=".34"/></linearGradient>` +
    `<clipPath id="arm"><path d="M-62 ${SLEEVE.length}L-72 80Q-72 -18 60 -34L140 60L62 ${SLEEVE.length}Z"/></clipPath></defs>` +
    sleeve('left', body, trim) + sleeve('right', body, trim) +
    `<path d="${yoke}" fill="${COLOR[trim]}"/><path d="${yoke}" fill="url(#knit)"/>` +
    `<g id="stitches" transform="translate(${LEFT} ${CHEST}) scale(${PX})" shape-rendering="crispEdges">${runs(body)}</g>` +
    `<rect x="${LEFT}" y="${CHEST}" width="${BODY}" height="${body.length * PX}" fill="url(#knit)"/>` +
    `<rect x="${LEFT}" y="96" width="${BODY}" height="${bottom - 96}" fill="url(#round)"/>` +
    `<g id="hem"><rect x="${LEFT + 8}" y="${bottom}" width="${BODY - 16}" height="${HEM}" rx="8" fill="${COLOR[trim]}"/><rect x="${LEFT + 8}" y="${bottom}" width="${BODY - 16}" height="${HEM}" rx="8" fill="url(#rib)"/></g>` +
    `<g id="collar"><path d="${collar}" fill="${COLOR[trim]}"/><path d="${collar}" fill="url(#rib)"/></g>` +
    lights() + (tag ? paperTag(tag) : '') + `</svg>`
}
