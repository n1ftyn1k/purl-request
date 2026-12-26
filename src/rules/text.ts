const LINES = 3
const WIDTH = 16
const REMARK = 140

const BLOCKED = new Set(
  ('fuck fucks fucked fucking shit shits shitty bullshit bitch bitches cunt cunts dick dicks cock cocks pussy ' +
    'ass asses asshole arse bastard bastards whore whores slut sluts tits porn sex sexy rape raped rapist ' +
    'nazi nazis hitler kill kills killed killing murder suicide retard retarded fat ugly crap piss damn ' +
    // Claims about Nikhil's life that a stranger could believe.
    'married wedding honeymoon engaged bride wife husband fiance fiancee divorce divorced pregnant arrested jail prison fired drunk').split(' '),
)
const DIGITS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' }

function blocked(lines: string[]): boolean {
  const rows = lines.map(line =>
    line.toLowerCase().replace(/'s\b/g, '').replace(/[013457]/g, d => DIGITS[d]!).replace(/[^a-z ]/g, '').split(' ').filter(Boolean),
  )
  const words = rows.flat()
  // A word can also be cut by a line break or spelled out one letter at a time.
  rows.forEach((row, i) => {
    const next = rows[i + 1]
    if (row.length && next?.length) words.push(row.at(-1)! + next[0]!)
  })
  words.push(...rows.flat().map(w => (w.length === 1 ? w : ' ')).join('').split(' '))
  return words.some(w => BLOCKED.has(w))
}

/** Why these lines can't be knitted, or null when they can. */
export function checkLines(lines: string[]): string | null {
  if (lines.length < 1 || lines.length > LINES) return `use 1 to ${LINES} lines`
  for (const line of lines) {
    if (!line.trim()) return 'a line is empty'
    if (line.length > WIDTH) return `"${line}" is ${line.length} characters; the most is ${WIDTH}`
    if (!/^[A-Z0-9 .,!?'-]+$/.test(line)) return `"${line}" has a character with no stitch pattern`
  }
  return blocked(lines) ? 'it has a word Nana would not say' : null
}

/** The remark in plain characters, or null when it isn't fit to publish. */
export function cleanRemark(text: string): string | null {
  const plain = text.trim().replace(/[‘’]/g, "'").replace(/ ?[–—] ?/g, ' - ')
    .replace(/…/g, '...').replace(/[;:]/g, ',').replace(/["“”()]/g, '')
  if (!plain || plain.length > REMARK) return null
  if (!/^[A-Za-z0-9 .,!?'-]+$/.test(plain)) return null
  if (/\bhttps?\b|\bwww\b|[a-z0-9]\.[a-z]{2,}/i.test(plain)) return null
  return blocked([plain]) ? null : plain
}
