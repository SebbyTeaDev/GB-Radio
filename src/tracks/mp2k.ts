/**
 * Track support for MusicPlayer2000 ("MP2K", "Sappy"), the sound engine
 * Nintendo shipped with the GBA SDK and that most GBA games use.
 *
 * A GBA cartridge has no music files. It has the engine's code, a table of
 * songs (music and sound effects alike) and the engine's own sequence data.
 * So a "track" is played by running the cartridge's engine on one song:
 * the game is given a new, tiny start-up program that initialises the
 * engine, starts song N and then does nothing but keep the engine running.
 *
 * The technique (and the way the engine's functions are located) follows
 * loveemu's saptapper, the tool behind most GSF soundtrack rips.
 */

import { gbaRequest, installGbaPlayer } from './gbaPlayer'
import type { TrackPlan } from './plan'

const ROM_BASE = 0x08000000

export interface Mp2kEngine {
  /** ROM offsets of the engine's functions. */
  init: number
  main: number
  vsync: number
  selectSong: number
  /** ROM offset of the song table. */
  songTable: number
  songCount: number
}

export interface Mp2kSong {
  /** Index in the game's song table. */
  index: number
  tracks: number
  /** Which of the engine's players the song runs on (music and effects use different ones). */
  player: number
  loops: boolean
  /** Estimated seconds from the start to the loop point, or to the end. */
  seconds: number
}

const u32 = (rom: Uint8Array, at: number) =>
  (rom[at] | (rom[at + 1] << 8) | (rom[at + 2] << 16) | (rom[at + 3] << 24)) >>> 0

/** ROM offset for a GBA address, or -1 when it does not point into this ROM. */
function offsetOf(rom: Uint8Array, address: number): number {
  const offset = address - ROM_BASE
  return address >= ROM_BASE && offset < rom.length ? offset : -1
}

// m4aSongNumStart as agbcc compiled it. A few bytes vary between SDK versions.
const SELECT_SONG = [
  0x00, 0xb5, 0x00, 0x04, 0x07, 0x4a, 0x08, 0x49, 0x40, 0x0b, 0x40, 0x18, 0x83, 0x88, 0x59, 0x00, 0xc9, 0x18,
  0x89, 0x00, 0x89, 0x18, 0x0a, 0x68, 0x01, 0x68, 0x10, 0x1c, 0x00, 0xf0,
]
const SELECT_SONG_SLACK = 8

function findSelectSong(rom: Uint8Array): number {
  const end = rom.length - 48
  for (let at = 0; at < end; at += 4) {
    if (rom[at] !== 0x00 || rom[at + 1] !== 0xb5 || rom[at + 2] !== 0x00 || rom[at + 3] !== 0x04) continue
    let misses = 0
    for (let i = 4; i < SELECT_SONG.length && misses <= SELECT_SONG_SLACK; i++) {
      if (rom[at + i] !== SELECT_SONG[i]) misses++
    }
    if (misses > SELECT_SONG_SLACK) continue
    if (offsetOf(rom, u32(rom, at + 40)) >= 0) return at
  }
  return -1
}

/** Searches backwards for a function start. A pattern byte of -1 matches anything. */
function findBackwards(rom: Uint8Array, from: number, reach: number, patterns: number[][]): number {
  for (let at = from - 4; at >= Math.max(0, from - reach); at -= 4) {
    if (patterns.some((p) => p.every((byte, i) => byte < 0 || rom[at + i] === byte))) return at
  }
  return -1
}

function findVsync(rom: Uint8Array, init: number): number {
  const reach = 0x1800
  // ldr r0,=SOUND_INFO_PTR; ldr r0,[r0]; ldr r2,=ID_NUMBER; ldr r3,[r0]
  for (let at = init - 4; at >= Math.max(0, init - reach); at -= 4) {
    if (rom[at + 1] !== 0x48 || rom[at + 2] !== 0x00 || rom[at + 3] !== 0x68) continue
    if (rom[at + 5] !== 0x4a || rom[at + 6] !== 0x03 || rom[at + 7] !== 0x68) continue
    if (rom[at + 12] === 0x70 && rom[at + 13] === 0x47) continue // a look-alike that returns at once
    return at
  }
  // Variant used by a few later games: push {lr}; ldr r0,=..; ldr r2,[r0]; ldr r0,[r2]; ldr r1,=..
  for (let at = init + 4; at < Math.min(rom.length - 10, init + reach); at += 4) {
    if (rom[at] !== 0x00 || rom[at + 1] !== 0xb5 || rom[at + 3] !== 0x48) continue
    if (rom[at + 4] === 0x02 && rom[at + 5] === 0x68 && rom[at + 6] === 0x10 && rom[at + 7] === 0x68 && rom[at + 9] === 0x49) {
      return at
    }
  }
  return -1
}

/** Locates the MP2K engine in a GBA game, or returns null when the game does not use it. */
export function findEngine(rom: Uint8Array): Mp2kEngine | null {
  const selectSong = findSelectSong(rom)
  if (selectSong < 0) return null
  const songTable = offsetOf(rom, u32(rom, selectSong + 40))
  // m4aSoundMain sits just before m4aSongNumStart, and m4aSoundInit just before that.
  const main = findBackwards(rom, selectSong, 0x20, [[0x00, 0xb5]])
  if (main < 0) return null
  const init = findBackwards(rom, main, 0x100, [
    [0x70, 0xb5, -1, 0x48], // push {r4-r6,lr}; ldr r0,=SoundMainRAM  (the literal's position varies by game)
    [0xf0, 0xb5, 0x47, 0x46], // push {r4-r7,lr}; mov r7,r8
  ])
  if (init < 0) return null
  const vsync = findVsync(rom, init)
  if (vsync < 0) return null

  let songCount = 0
  while (songTable + songCount * 8 + 8 <= rom.length && offsetOf(rom, u32(rom, songTable + songCount * 8)) >= 0) {
    songCount++
  }
  return { init, main, vsync, selectSong, songTable, songCount }
}

// Lengths, in ticks, of the engine's wait commands 0x80..0xB0. 24 ticks are one beat.
// prettier-ignore
const WAITS = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
  28, 30, 32, 36, 40, 42, 44, 48, 52, 54, 56, 60, 64, 66, 68, 72, 76, 78, 80, 84, 88, 90, 92, 96,
]

const FINE = 0xb1
const GOTO = 0xb2
const PATT = 0xb3
const PEND = 0xb4
const REPT = 0xb5
const TEMPO = 0xbb

interface Walk {
  seconds: number
  loops: boolean
  ok: boolean
}

/**
 * Follows one track's commands up to its loop point or end, adding up the time.
 * Every argument byte is below 0x80, so only pointers have to be stepped over.
 */
function walkTrack(rom: Uint8Array, start: number, bpm: number): Walk & { bpm: number } {
  let at = start
  let seconds = 0
  let back = -1 // return position while inside a pattern
  for (let steps = 0; steps < 200_000 && at >= 0 && at < rom.length; steps++) {
    const byte = rom[at++]
    if (byte >= 0x80 && byte <= 0xb0) {
      seconds += (WAITS[byte - 0x80] / 24) * (60 / bpm)
    } else if (byte === FINE) {
      return { seconds, loops: false, ok: true, bpm }
    } else if (byte === GOTO) {
      return { seconds, loops: true, ok: true, bpm }
    } else if (byte === PATT) {
      const target = offsetOf(rom, u32(rom, at))
      if (back < 0) {
        back = at + 4
        at = target
      } else {
        at += 4 // patterns do not nest
      }
    } else if (byte === PEND) {
      if (back >= 0) {
        at = back
        back = -1
      }
    } else if (byte === REPT) {
      at += 5
    } else if (byte === TEMPO) {
      bpm = Math.max(2, rom[at++] * 2)
    }
  }
  return { seconds, loops: false, ok: false, bpm }
}

/** Reads the song table, skipping empty and broken entries. Sound effects are included. */
export function listSongs(rom: Uint8Array, engine: Mp2kEngine): Mp2kSong[] {
  const songs: Mp2kSong[] = []
  const seen = new Set<number>()
  for (let index = 0; index < engine.songCount; index++) {
    const entry = engine.songTable + index * 8
    const header = offsetOf(rom, u32(rom, entry))
    if (header < 0 || seen.has(header) || header + 8 > rom.length) continue
    seen.add(header)
    const tracks = rom[header]
    if (tracks === 0 || tracks > 16) continue
    if (offsetOf(rom, u32(rom, header + 4)) < 0) continue // instrument set

    let seconds = 0
    let loops = false
    let ok = true
    let bpm = 150 // the engine's default tempo
    for (let t = 0; t < tracks; t++) {
      const track = offsetOf(rom, u32(rom, header + 8 + t * 4))
      if (track < 0) {
        ok = false
        break
      }
      const walk = walkTrack(rom, track, bpm)
      if (!walk.ok) {
        ok = false
        break
      }
      if (t === 0) bpm = walk.bpm // tempo changes live on the first track
      seconds = Math.max(seconds, walk.seconds)
      loops ||= walk.loops
    }
    if (!ok) continue
    songs.push({ index, tracks, player: rom[entry + 4] | (rom[entry + 5] << 8), loops, seconds })
  }
  return songs
}

/**
 * Picks the songs worth broadcasting: the ones on the music player, leaving
 * out sound effects and jingles too short to be a track.
 */
export function pickMusic(songs: Mp2kSong[], minSeconds = 10): Mp2kSong[] {
  const votes = new Map<number, number>()
  for (const song of songs) {
    if (song.loops && song.tracks >= 2) votes.set(song.player, (votes.get(song.player) ?? 0) + 1)
  }
  const musicPlayer = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (musicPlayer === undefined) return []
  return songs.filter((song) => song.player === musicPlayer && song.seconds >= minSeconds)
}

/** Finds the MP2K engine and its music in a GBA game and prepares it for track play. */
export function planMp2k(rom: Uint8Array): TrackPlan | null {
  const engine = findEngine(rom)
  if (!engine) return null
  const music = pickMusic(listSongs(rom, engine))
  if (!music.length) return null
  const player = installTrackPlayer(rom, engine)
  if (!player) return null
  return {
    engine: 'MusicPlayer2000',
    tracks: music.map((song) => ({ song: song.index, seconds: song.seconds, loops: song.loops })),
    image: player.image,
    songAt: player.songAt,
    songBytes: 4,
    request: gbaRequest,
  }
}

/** Installs the track player for a located MP2K engine. */
export function installTrackPlayer(rom: Uint8Array, engine: Mp2kEngine) {
  return installGbaPlayer(rom, { init: engine.init, frame: [engine.main], vsync: engine.vsync, play: engine.selectSong })
}
