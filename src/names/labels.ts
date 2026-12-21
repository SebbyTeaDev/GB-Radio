/**
 * Turns the song labels found in decompilation projects (MUS_CYCLING,
 * BGM_TITLE_SCREEN, SONG_PROLOGUE) into readable names, and reads the
 * source formats those labels come in. Used by scripts/import-names.mjs.
 */

const PREFIX = /^(MUS|MUSIC|BGM|SONG)_/

const WORDS: Record<string, string> = {
  VS: 'Vs.', MT: 'Mt.', SS: 'S.S.', TMHM: 'TM/HM', TV: 'TV', PC: 'PC', RS: 'RS', RG: 'RG', GSC: 'GSC', TA: 'TA',
  OF: 'of', THE: 'the', AND: 'and', TO: 'to', IN: 'in', A: 'a', FOR: 'for', ON: 'on',
  POKE: 'Poké', POKEMON: 'Pokémon',
}

/** MUS_VS_GYM_LEADER -> "Vs. Gym Leader", MUSIC_ROUTE_12 -> "Route 12", MUS_ROUTE1 -> "Route 1". */
export function tidyLabel(label: string): string {
  const words = label
    .replace(PREFIX, '')
    .replace(/([A-Za-z])(\d)/g, '$1_$2')
    .split('_')
    .filter(Boolean)
  const name = words.map((word) => WORDS[word.toUpperCase()] ?? word[0].toUpperCase() + word.slice(1).toLowerCase()).join(' ')
  return name[0].toUpperCase() + name.slice(1)
}

/** Labels that mark a gap in the song table, not a song. */
const isPlaceholder = (label: string) => /_(DUMMY|NONE|EMPTY|UNUSED|NULL|STOP)(_|$)/.test(label)

function keep(names: Map<number, string>, label: string, value: number): void {
  if (PREFIX.test(label) && !isPlaceholder(label) && !names.has(value)) names.set(value, tidyLabel(label))
}

/** Reads C: `#define LABEL 12` / `0x0C` lines and `enum { LABEL, LABEL = 5, ... }` bodies. */
export function parseC(text: string): Map<number, string> {
  const names = new Map<number, string>()
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  for (const match of code.matchAll(/^[ \t]*#define[ \t]+(\w+)[ \t]+(0x[0-9a-fA-F]+|\d+)[ \t]*$/gm)) {
    keep(names, match[1], Number(match[2]))
  }
  for (const body of code.matchAll(/\benum\b[^{;]*\{([^}]*)\}/g)) {
    let next = 0
    for (const entry of body[1].split(',')) {
      const match = /^\s*(\w+)\s*(?:=\s*(0x[0-9a-fA-F]+|\d+))?\s*$/.exec(entry)
      if (!match) continue
      if (match[2] !== undefined) next = Number(match[2])
      keep(names, match[1], next++)
    }
  }
  return names
}

/** Reads assembly: a run of `const LABEL` lines, numbered from 0 after `const_def`. */
export function parseAsm(text: string): Map<number, string> {
  const names = new Map<number, string>()
  let next = -1
  for (const line of text.split('\n')) {
    const code = line.split(';')[0].trim()
    if (/^const_def\b/.test(code)) {
      if (next >= 0) break // a second list starts: the songs are done
      next = 0
    } else if (next >= 0) {
      const label = /^const\s+(\w+)/.exec(code)?.[1]
      if (label) keep(names, label, next++)
    }
  }
  return names
}
