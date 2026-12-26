import { describe, expect, test } from 'vitest'
import { checkLines, cleanRemark } from './text.js'

describe('checkLines', () => {
  test('accepts one to three short lines', () => {
    expect(checkLines(['HE IS SLIM', 'ENOUGH.', 'FEED HIM.'])).toBeNull()
    expect(checkLines(["DON'T, WAIT-A-1!"])).toBeNull()
  })
  test.each([
    ['17 characters', ['ABCDEFGHIJKLMNOPQ']],
    ['4 lines', ['A', 'B', 'C', 'D']],
    ['no lines', []],
    ['an empty line', ['A', '']],
    ['a line of spaces', ['A', '   ']],
    ['lower case', ['He is slim']],
    ['a character with no stitch pattern', ['CALL @ME']],
  ])('refuses %s', (_name, lines) => {
    expect(checkLines(lines)).toEqual(expect.any(String))
  })
  test.each([
    ['a blocked word', ['OH SHIT']],
    ['one split across lines', ['OH SH', 'IT DEAR']],
    ['one spelled with digits', ['OH SH1T']],
    ['one spaced out', ['S H I T']],
  ])('refuses %s', (_name, lines) => {
    expect(checkLines(lines)).toMatch(/word/)
  })
  test('refuses a claim about his private life that a stranger could believe', () => {
    expect(checkLines(['A REGISTRY?', 'YOU MARRIED AND', 'I GOT NO CAKE'])).toMatch(/word/)
    expect(checkLines(['YOUR WEDDING', 'AND NO INVITE?'])).toMatch(/word/)
    expect(checkLines(["YOUR WIFE'S", 'A LUCKY WOMAN'])).toMatch(/word/)
    expect(cleanRemark('The bride’s name is on the list.')).toBeNull()
    expect(checkLines(['ONE WAKE-UP?', 'AS A BABY YOU', 'GAVE ME NINE'])).toBeNull()
  })
  test('does not see a blocked word inside innocent ones', () => {
    expect(checkLines(['CLASS PASS', 'THIS HITS HOME'])).toBeNull()
  })
})

describe('cleanRemark', () => {
  test('keeps an ordinary remark and trims it', () => {
    expect(cleanRemark("  Third release this month. Who keeps letting you out? ")).toBe(
      'Third release this month. Who keeps letting you out?',
    )
  })
  test('turns typographic quotes and dashes into plain ones', () => {
    expect(cleanRemark('You don’t call — ever.')).toBe("You don't call - ever.")
  })
  test('makes ordinary punctuation knittable instead of refusing it', () => {
    expect(cleanRemark('He said "soon"; soon is not a day (I checked): never\u2026')).toBe('He said soon, soon is not a day I checked, never...')
  })
  test('accepts 140 characters and refuses 141', () => {
    expect(cleanRemark('a'.repeat(140))).toHaveLength(140)
    expect(cleanRemark('a'.repeat(141))).toBeNull()
  })
  test.each([
    ['a mention', 'Call me @octocat'],
    ['a link', 'See https://example.com'],
    ['a bare web address', 'See example.com for more'],
    ['a backtick', 'Eat `soup`'],
    ['HTML', 'Eat <b>soup</b>'],
    ['an issue number', 'fixes #31'],
    ['a line break', 'Eat\nsoup'],
    ['nothing', '   '],
    ['a blocked word', 'What is this shit'],
  ])('refuses %s', (_name, text) => {
    expect(cleanRemark(text)).toBeNull()
  })
})
