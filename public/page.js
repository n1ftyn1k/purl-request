import { glyph } from './sweater/glyphs.js'
import { knit, WIDTH } from './sweater/stitches.js'
import { CANVAS, CHEST, PX, toSvg } from './sweater/svg.js'

const DIARY = 'https://raw.githubusercontent.com/n1ftyn1k/n1ftyn1k/nana/diary/state.json'
const COLORS = { holly: '#C8102E', pine: '#0B6B3A', cream: '#F6EEDC', tinsel: '#E3B023', pink: '#FF2E93', lime: '#B6FF00' }
const SIX_HOURS = 6 * 3_600_000
const $ = id => document.getElementById(id)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

const drawing = markup => document.importNode(new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement, true)

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function headline() {
  for (const [text, color] of [['YOUR GITHUB, KNITTED.', COLORS.holly], ['AGAINST YOUR WILL.', COLORS.pine]]) {
    const stitches = [...text].flatMap((char, i) =>
      glyph(char).flatMap((row, y) => [...row].flatMap((cell, x) =>
        cell === '#' ? `M${(i * 6 + x) * 10} ${y * 10}l5 4l5 -4v6l-5 4l-5 -4z` : []))).join('')
    $('headline').append(drawing(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${text.length * 60 - 10} 72"><path fill="${color}" d="${stitches}"/></svg>`))
  }
}

async function read(address) {
  const response = await fetch(address, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`${response.status}`)
  return response.json()
}

/** The Sprite serves its own copy. The shared page reads the one Nana commits to GitHub. */
const readSweater = () => read('state.json').catch(() => read(DIARY))

const day = at => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

function note(entry, side) {
  const { source, move, remark, remembered } = entry
  const item = element('li', `note ${side}`)
  if (source) {
    const from = element('p', 'from')
    const link = element('a', '', source.repo)
    if (source.url.startsWith('https://github.com/')) link.href = source.url
    from.append(link, `, ${day(source.at)}`)
    item.append(from, element('p', 'wrote', source.text))
  } else item.append(element('p', 'from', day(entry.at)), element('p', 'wrote', move.lines ? 'He wrote nothing.' : 'He wore the sweater.'))
  if (move.lines) item.append(element('p', 'knitted', move.lines.join(' ')))
  item.append(element('p', 'remark', `“${remark}”`))
  if (remembered) item.append(element('p', 'memory', `She remembered “${remembered}”`))
  return item
}

function notes(entries) {
  let row = 0
  let count = 0
  for (const entry of entries.toReversed()) {
    const height = knit([entry]).length
    if (entry.move.lines || entry.move.kind === 'thanks') {
      const item = note(entry, count++ % 2 ? 'left' : 'right')
      item.dataset.y = String(CHEST + row * PX)
      $('notes').append(item)
    }
    row += height
  }
}

/** Pins each tag beside its own rows, and pushes it down when the one above needs the room. */
function pin(svg) {
  const wide = matchMedia('(min-width: 960px)').matches
  const scale = svg.getBoundingClientRect().width / CANVAS
  const free = { left: 0, right: 0 }
  let end = 0
  for (const item of $('notes').children) {
    if (!wide) { item.style.top = ''; continue }
    const side = item.classList.contains('left') ? 'left' : 'right'
    const top = Math.max(Number(item.dataset.y) * scale + 6, free[side])
    item.style.top = `${top}px`
    free[side] = top + item.offsetHeight + 18
    end = Math.max(end, free[side])
  }
  document.querySelector('main').style.minHeight = wide ? `${end}px` : ''
}

/** Knits the newest rows one stitch at a time, from the bottom up. */
function knitIn(svg, rows) {
  const ns = 'http://www.w3.org/2000/svg'
  const group = svg.querySelector('#stitches')
  const total = Number(svg.dataset.rows)
  const make = (name, attributes, parent) => {
    const node = document.createElementNS(ns, name)
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
    parent.append(node)
    return node
  }
  const clip = make('clipPath', { id: 'knitted' }, svg.querySelector('defs'))
  const done = make('path', {}, clip)
  const needles = make('g', { id: 'needles' }, svg)
  for (const [dx, dy] of [[150, -120], [-150, -120]]) {
    make('path', { d: `M0 0L${dx} ${dy}`, stroke: '#7A5632', 'stroke-width': 9, 'stroke-linecap': 'round' }, needles)
    make('circle', { cx: dx, cy: dy, r: 11, fill: '#C8102E' }, needles)
  }
  const wool = make('rect', { width: WIDTH, height: rows, fill: '#d9ccb0' }, group)
  group.prepend(wool)
  const stitched = [...group.querySelectorAll('path')]
  for (const path of stitched) path.setAttribute('clip-path', 'url(#knitted)')

  const all = rows * WIDTH
  const started = performance.now()
  const step = now => {
    const stitch = Math.min(all, Math.floor(((now - started) / 2200) * all))
    const row = Math.floor(stitch / WIDTH)
    const along = stitch % WIDTH
    const top = rows - row
    const x = row % 2 ? WIDTH - along : along
    done.setAttribute('d', `M0 ${top}h${WIDTH}V${Math.max(total, 9999)}H0z` + (top > 0 ? (row % 2 ? `M${x} ${top - 1}H${WIDTH}v1H${x}z` : `M0 ${top - 1}H${x}v1H0z`) : ''))
    const left = (CANVAS - WIDTH * PX) / 2
    needles.setAttribute('transform', `translate(${left + x * PX} ${CHEST + (top - 0.5) * PX}) rotate(${stitch % 8 < 4 ? 3 : -3})`)
    if (stitch < all) return requestAnimationFrame(step)
    needles.remove()
    wool.remove()
    for (const path of stitched) path.removeAttribute('clip-path')
  }
  requestAnimationFrame(step)
}

function basket(left) {
  for (const [yarn, color] of Object.entries(COLORS)) {
    const endless = !(yarn in left)
    const item = element('li', endless || left[yarn] > 0 ? '' : 'gone')
    item.append(drawing(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><circle cx="30" cy="30" r="27" fill="${color}"/><path d="M8 18Q30 6 52 20M4 30Q30 12 56 32M8 44Q30 20 54 42M20 5Q4 30 22 55M36 4Q18 30 40 56" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="2.5"/></svg>`),
      element('span', '', `${yarn[0].toUpperCase()}${yarn.slice(1)}: ${endless ? 'endless' : left[yarn] || 'none'}`))
    $('yarns').append(item)
  }
  $('basket').hidden = false
}

function status(entries) {
  const awake = location.hostname.endsWith('.sprites.app')
  $('wake').hidden = awake
  if (!entries.length) {
    $('nana').textContent = awake ? 'You woke Nana. She is still finding her needles.' : 'Nana is still finding her needles. Come back in a few hours.'
    return
  }
  const time = at => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const last = `last knitted on ${time(entries.at(-1).at)}`
  $('nana').textContent = awake
    ? `You woke Nana. She ${last}. Her next row is due on ${time((Math.floor(Date.now() / SIX_HOURS) + 1) * SIX_HOURS)}.`
    : `Nana is asleep. She ${last}.`
}

function show({ basket: left, entries, prUrl }) {
  const svg = drawing(toSvg(knit(entries), {}))
  const words = entries.findLast(entry => entry.move.lines)?.move.lines.join(' ')
  if (words) svg.setAttribute('aria-label', `An ugly hand-knitted sweater. Across the chest it says: ${words}`)
  $('picture').append(svg)
  notes(entries)
  pin(svg)
  addEventListener('resize', () => pin(svg))
  document.fonts.ready.then(() => pin(svg))
  if (left) basket(left)
  if (prUrl?.startsWith('https://github.com/')) Object.assign($('pull'), { href: prUrl, hidden: false })
  $('catchup').hidden = !entries.some(entry => entry.catchUp)
  status(entries)
  if (entries.length && !calm) knitIn(svg, knit(entries.slice(-1)).length)
}

headline()
readSweater().then(show, () => show({ entries: [] }))
