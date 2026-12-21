/**
 * The track player for Game Boy Advance games.
 *
 * A GBA sound engine is driven by a handful of routines: set up, start song
 * N, one or more routines called once per frame and, for some engines,
 * another called from the V-blank interrupt. The player is a tiny replacement
 * start-up program that calls exactly those and nothing else of the game.
 */
import type { KeyStep } from './plan'

const ROM_BASE = 0x08000000

/** ROM offsets of an engine's routines (Thumb code). */
export interface GbaEngine {
  init: number
  /** Called once per frame, in this order. */
  frame: number[]
  /** Called from the V-blank interrupt, when the engine has such a routine. */
  vsync?: number
  /** Called with the song number in r0. */
  play: number
}

/*
 * The replacement start-up program, in ARM code:
 *
 *   start:  enable interrupts
 *           call init
 *           install `irq` as the interrupt handler, turn on the V-blank interrupt
 *           call play(song)
 *   loop:   call the engine's per-frame routines
 *           wait for V-blank
 *           read the keypad; on a request, call play(requested song)
 *           b loop
 *
 * Songs are requested through the keypad so the game never has to be
 * reloaded (see `gbaRequest` below).
 *   irq:    acknowledge the interrupt, tell the BIOS it happened
 *           on V-blank, call the engine's V-blank routine if it has one
 */
type Item =
  | number // a finished instruction
  | { label: string }
  | { ldr: number; from: string } // ldr rN, [label]
  | { adr: number; to: string } // rN = address of label
  | { b: string; if?: 'eq' | 'ne' } // branch to label
  | { word: string } // data, filled in per game

const CALL_R3: Item[] = [
  0xe1a0e00f, // mov lr, pc
  0xe12fff13, // bx  r3   (the engine's functions are Thumb code)
]

// prettier-ignore
const program = (frameCalls: number, withVsync: boolean): Item[] => [
  0xe3a04000,                     // mov   r4, #0            r4: request button was down last frame
  0xe3a05000,                     // mov   r5, #0            r5: high byte of the requested song
  0xe10f0000,                     // mrs   r0, cpsr
  0xe3c00080,                     // bic   r0, r0, #0x80
  0xe121f000,                     // msr   cpsr_c, r0        interrupts on
  { ldr: 3, from: 'init' }, ...CALL_R3,
  { ldr: 0, from: 'irq_vector' },
  { adr: 1, to: 'irq' },
  0xe5801000,                     // str   r1, [r0]
  0xe3a00301,                     // mov   r0, #0x04000000
  0xe3a01008,                     // mov   r1, #8
  0xe1c010b4,                     // strh  r1, [r0, #4]      DISPSTAT: V-blank interrupt
  0xe2800c02,                     // add   r0, r0, #0x200
  0xe3a01001,                     // mov   r1, #1
  0xe1c010b0,                     // strh  r1, [r0]          IE: V-blank
  0xe1c010b8,                     // strh  r1, [r0, #8]      IME: on
  { ldr: 0, from: 'song' },
  { ldr: 3, from: 'select_song' }, ...CALL_R3,
  { label: 'loop' },
  ...Array.from({ length: frameCalls }, (_, i): Item[] => [{ ldr: 3, from: `frame${i}` }, ...CALL_R3]).flat(),
  0xef050000,                     // swi   0x05              VBlankIntrWait
  0xe3a00301,                     // mov   r0, #0x04000000
  0xe2800e13,                     // add   r0, r0, #0x130
  0xe1d010b0,                     // ldrh  r1, [r0]          KEYINPUT, a 0 bit is a pressed key
  0xe1e01001,                     // mvn   r1, r1
  0xe3110c01,                     // tst   r1, #0x100        R held:
  0x120150ff,                     // andne r5, r1, #0xff       the other keys are the song's high byte
  0xe2012c02,                     // and   r2, r1, #0x200    L held:
  0xe3520000,                     // cmp   r2, #0
  0x03a04000,                     // moveq r4, #0
  { b: 'loop', if: 'eq' },
  0xe3540000,                     // cmp   r4, #0            only act when L goes down
  { b: 'loop', if: 'ne' },
  0xe3a04001,                     // mov   r4, #1
  0xe20100ff,                     // and   r0, r1, #0xff       the other keys are the low byte
  0xe1800405,                     // orr   r0, r0, r5, lsl #8
  { ldr: 3, from: 'select_song' }, ...CALL_R3,
  { b: 'loop' },

  { label: 'irq' },
  0xe3a03301,                     // mov   r3, #0x04000000
  0xe2833c02,                     // add   r3, r3, #0x200
  0xe5931000,                     // ldr   r1, [r3]          IE | IF << 16
  0xe0010821,                     // and   r0, r1, r1, lsr #16
  0xe1c300b2,                     // strh  r0, [r3, #2]      acknowledge
  { ldr: 2, from: 'bios_flags' },
  0xe1d210b0,                     // ldrh  r1, [r2]
  0xe1811000,                     // orr   r1, r1, r0
  0xe1c210b0,                     // strh  r1, [r2]
  ...(withVsync ? [
    0xe3100001,                   // tst   r0, #1            V-blank?
    0x012fff1e,                   // bxeq  lr
    { ldr: 3, from: 'vsync' } as Item,
    0xe92d4000,                   // push  {lr}
    ...CALL_R3,
    0xe8bd4000,                   // pop   {lr}
  ] : []),
  0xe12fff1e,                     // bx    lr

  { label: 'init' },        { word: 'init' },
  { label: 'select_song' }, { word: 'select_song' },
  ...Array.from({ length: frameCalls }, (_, i): Item[] => [{ label: `frame${i}` }, { word: `frame${i}` }]).flat(),
  { label: 'vsync' },       { word: 'vsync' },
  { label: 'song' },        { word: 'song' },
  { label: 'irq_vector' },  0x03007ffc,
  { label: 'bios_flags' },  0x03007ff8,
]

const isLabel = (item: Item): item is { label: string } => typeof item === 'object' && 'label' in item

function assemble(words: Record<string, number>, frameCalls: number, withVsync: boolean): { code: Uint32Array; labels: Map<string, number> } {
  const items = program(frameCalls, withVsync)
  const labels = new Map<string, number>()
  let size = 0
  for (const item of items) {
    if (isLabel(item)) labels.set(item.label, size)
    else size += 4
  }
  const code = new Uint32Array(size / 4)
  let at = 0
  for (const item of items) {
    if (isLabel(item)) continue
    const pc = at + 8 // an ARM instruction sees the program counter two instructions ahead
    let word: number
    if (typeof item === 'number') word = item
    else if ('ldr' in item) word = 0xe59f0000 | (item.ldr << 12) | (labels.get(item.from)! - pc)
    else if ('adr' in item) word = 0xe28f0000 | (item.adr << 12) | (labels.get(item.to)! - pc)
    else if ('b' in item) {
      const condition = item.if === 'eq' ? 0x0a : item.if === 'ne' ? 0x1a : 0xea
      word = (condition << 24) | (((labels.get(item.b)! - pc) >> 2) & 0xffffff)
    }
    else word = words[item.word]
    code[at / 4] = word >>> 0
    at += 4
  }
  return { code, labels }
}

const MAX_ROM = 32 * 1024 * 1024

export interface TrackRom {
  /** The game with the track player installed. */
  image: Uint8Array
  /** Offset in `image` of the 32-bit little-endian number of the song played at start-up. */
  songAt: number
}

/**
 * Returns a copy of the game that, instead of starting the game, plays one
 * song from its song table, then others on request.
 */
export function installGbaPlayer(rom: Uint8Array, engine: GbaEngine): TrackRom | null {
  // The player only uses addresses relative to itself, so it can be built before it has a home.
  const thumb = (offset: number) => (ROM_BASE + offset) | 1
  const { code, labels } = assemble(
    {
      init: thumb(engine.init),
      select_song: thumb(engine.play),
      ...Object.fromEntries(engine.frame.map((routine, i) => [`frame${i}`, thumb(routine)])),
      vsync: engine.vsync === undefined ? 0 : thumb(engine.vsync),
      song: 0,
    },
    engine.frame.length,
    engine.vsync !== undefined,
  )
  const bytes = code.length * 4

  let at = (rom.length + 3) & ~3
  let image: Uint8Array
  if (at + bytes <= MAX_ROM) {
    image = new Uint8Array(at + bytes)
    image.set(rom)
  } else {
    at = findPadding(rom, bytes)
    if (at < 0) return null
    image = rom.slice()
  }

  const view = new DataView(image.buffer)
  code.forEach((word, i) => view.setUint32(at + i * 4, word, true))
  // The game's first instruction becomes a jump to the track player.
  view.setUint32(0, (0xea000000 | (((at - 8) >> 2) & 0xffffff)) >>> 0, true)
  return { image, songAt: at + labels.get('song')! }
}

/** Finds unused space (a run of one repeated filler byte) at the end of a full-size ROM. */
function findPadding(rom: Uint8Array, bytes: number): number {
  for (let end = rom.length & ~3; end - bytes >= 0x1000; end -= 0x1000) {
    const filler = rom[end - 1]
    if (filler !== 0xff && filler !== 0x00) continue
    let free = true
    for (let i = end - bytes; i < end && free; i++) free = rom[i] === filler
    if (free) return end - bytes
  }
  return -1
}

/**
 * How a running track player is asked for another song: the song number goes
 * over the keypad, one byte at a time on eight keys (bit 0 first). Hold the
 * high byte's keys and tap R, then hold the low byte's keys and tap L.
 */
const BYTE_KEYS = ['a', 'b', 'select', 'start', 'right', 'left', 'up', 'down']

export function gbaRequest(song: number): KeyStep[] {
  const keys = (value: number) => BYTE_KEYS.filter((_, bit) => value & (1 << bit))
  return [
    { hold: keys((song >> 8) & 0xff), tap: 'r' },
    { hold: keys(song & 0xff), tap: 'l' },
  ]
}
