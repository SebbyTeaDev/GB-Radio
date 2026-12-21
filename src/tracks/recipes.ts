/**
 * Track support for individual games whose sound engine is their own.
 *
 * Where a shared engine can be recognised by its code (see mp2k.ts), a
 * one-off engine is easier to describe than to detect: this file lists, per
 * game, where the engine's routines are and which song numbers are music.
 * A recipe only applies to the exact release it was worked out on, which is
 * checked by the game code, the revision and the bytes at each routine.
 */
import { gbaRequest, installGbaPlayer, type GbaEngine } from './gbaPlayer'
import type { TrackPlan } from './plan'

interface GbaRecipe {
  /** Four-letter game code and revision byte from the header. */
  code: string
  revision: number
  engine: string
  routines: GbaEngine
  /** First bytes of each routine, to be sure this is the release the recipe was made for. */
  expect: [offset: number, bytes: number[]][]
  /** Song numbers that are music, in the game's own order. */
  songs(rom: Uint8Array): number[]
}

const SECONDS_ON_AIR = 150

const RECIPES: GbaRecipe[] = [
  {
    // Super Mario Advance 2: Super Mario World (USA)
    code: 'AA2E',
    revision: 0,
    engine: 'Super Mario Advance 2',
    // Each frame the game hands the engine the sound commands it queued
    // (0x9b274) and runs the sequencer and mixer (0x9ba80); `vsync` restarts
    // the sample output at V-blank.
    routines: { init: 0x9b258, vsync: 0x9ba74, frame: [0x9b274, 0x9ba80], play: 0x9b348 },
    expect: [
      [0x9b258, [0x00, 0xb5, 0x05, 0x48]], // push {lr}; ldr r0,=sound data
      [0x9ba80, [0x00, 0xb5, 0x02, 0xf0]], // push {lr}; bl process commands
      [0x9ba74, [0x00, 0xb5, 0x00, 0xf0]], // push {lr}; bl restart output
      [0x9b274, [0x00, 0xb5, 0x00, 0xf0]], // push {lr}; bl update music state
      [0x9b348, [0x30, 0xb5, 0x00, 0x04]], // push {r4,r5,lr}; lsl r0,#16
    ],
    songs(rom) {
      // The game's music table maps its 47 music numbers to sequences, two
      // bytes each; a few numbers share a sequence.
      const table = 0x177064
      const seen = new Set<number>()
      const songs: number[] = []
      for (let song = 1; song <= 0x2f; song++) {
        const sequence = rom[table + song * 2]
        if (sequence === 0 || seen.has(sequence)) continue
        seen.add(sequence)
        songs.push(song)
      }
      return songs
    },
  },
]

export function planRecipe(rom: Uint8Array, code: string): TrackPlan | null {
  const recipe = RECIPES.find(
    (r) =>
      r.code === code &&
      r.revision === rom[0xbc] &&
      r.expect.every(([offset, bytes]) => bytes.every((byte, i) => rom[offset + i] === byte)),
  )
  if (!recipe) return null
  const player = installGbaPlayer(rom, recipe.routines)
  if (!player) return null
  return {
    engine: recipe.engine,
    // Song lengths are not worked out for these engines: each song gets a
    // fixed slot, and one that ends early is skipped when it falls silent.
    tracks: recipe.songs(rom).map((song) => ({ song, seconds: 0, loops: true, slot: SECONDS_ON_AIR })),
    image: player.image,
    songAt: player.songAt,
    songBytes: 4,
    request: gbaRequest,
  }
}
