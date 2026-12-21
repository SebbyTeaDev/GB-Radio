// Imports track names from fan decompilation projects into names/.
//
//   node scripts/import-names.mjs
//
// Each project lists its game's songs in the cartridge's own order under
// descriptive labels. This script fetches those lists, tidies the labels into
// names and writes one JSON file per game. Names already in a file are kept,
// so hand corrections survive a re-import; only missing songs are added.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseAsm, parseC } from '../src/names/labels.ts'

const SOURCES = [
  // Game Boy Advance. `codes` are the first three letters of the game code.
  { file: 'gba/pokemon-firered-leafgreen.json', game: 'Pokemon FireRed / LeafGreen', codes: ['BPR', 'BPG'], repo: 'pret/pokefirered', path: 'include/constants/songs.h' },
  { file: 'gba/pokemon-ruby-sapphire.json', game: 'Pokemon Ruby / Sapphire', codes: ['AXV', 'AXP'], repo: 'pret/pokeruby', path: 'include/constants/songs.h' },
  { file: 'gba/pokemon-emerald.json', game: 'Pokemon Emerald', codes: ['BPE'], repo: 'pret/pokeemerald', path: 'include/constants/songs.h' },
  { file: 'gba/pokemon-pinball-ruby-sapphire.json', game: 'Pokemon Pinball: Ruby & Sapphire', codes: ['BPP'], repo: 'pret/pokepinballrs', path: 'include/constants/bg_music.h' },
  { file: 'gba/pokemon-mystery-dungeon-red.json', game: 'Pokemon Mystery Dungeon: Red Rescue Team', codes: ['B24'], repo: 'pret/pmd-red', path: 'include/constants/bg_music.h' },
  { file: 'gba/zelda-minish-cap.json', game: 'The Legend of Zelda: The Minish Cap', codes: ['BZM'], repo: 'zeldaret/tmc', path: 'include/sound.h' },
  { file: 'gba/sonic-advance.json', game: 'Sonic Advance', codes: ['ASO'], repo: 'SAT-R/sa1', path: 'include/constants/songs.h' },
  { file: 'gba/sonic-advance-2.json', game: 'Sonic Advance 2', codes: ['A2N'], repo: 'SAT-R/sa2', path: 'include/constants/sa2/songs.h' },
  { file: 'gba/sonic-advance-3.json', game: 'Sonic Advance 3', codes: ['B3S'], repo: 'SAT-R/sa3', path: 'include/constants/songs.h' },
  { file: 'gba/fire-emblem-sacred-stones.json', game: 'Fire Emblem: The Sacred Stones', codes: ['BE8'], repo: 'FireEmblemUniverse/fireemblem8u', path: 'include/constants/songs.h' },
  { file: 'gba/kirby-amazing-mirror.json', game: 'Kirby & The Amazing Mirror', codes: ['B8K'], repo: 'jiangzhengwenjz/katam', path: 'include/constants/songs.h' },
  // Game Boy / Game Boy Color.
  { file: 'gb/pokemon-gold-silver.json', game: 'Pokemon Gold / Silver', codes: ['AAU', 'AAX'], repo: 'pret/pokegold', path: 'constants/music_constants.asm' },
  { file: 'gb/pokemon-crystal.json', game: 'Pokemon Crystal', codes: ['BYT'], repo: 'pret/pokecrystal', path: 'constants/music_constants.asm' },
]

for (const source of SOURCES) {
  const target = `names/${source.file}`
  const response = await fetch(`https://raw.githubusercontent.com/${source.repo}/HEAD/${source.path}`)
  if (!response.ok) {
    console.log(`SKIPPED ${source.game}: ${response.status} for ${source.repo}/${source.path}`)
    continue
  }
  const text = await response.text()
  const imported = source.path.endsWith('.asm') ? parseAsm(text) : parseC(text)
  for (const [song, name] of imported) {
    // Leave out values that are flags or commands, not song numbers, and labels that say nothing.
    if (song > 0x3fff || /^(unknown\b.*|[0-9a-fx ]+)$/i.test(name)) imported.delete(song)
  }

  const existing = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')).tracks : {}
  const tracks = { ...Object.fromEntries(imported), ...existing }
  const sorted = Object.fromEntries(Object.entries(tracks).sort((a, b) => Number(a[0]) - Number(b[0])))

  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(
    target,
    JSON.stringify(
      {
        game: source.game,
        codes: source.codes,
        source: `Labels from https://github.com/${source.repo} (${source.path}), tidied into names`,
        tracks: sorted,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(`${String(Object.keys(sorted).length).padStart(4)} names  ${source.game}  (${imported.size} from ${source.repo})`)
}
