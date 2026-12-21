/**
 * The track player for Game Boy and Game Boy Color games.
 *
 * Every Game Boy sound engine boils down to three routines: set up, start
 * song N, and "update" (called once per frame). The player calls exactly
 * those and nothing else of the game. Set-up is called again before every
 * song, so nothing of the previous song is left playing.
 *
 * It runs from RAM so that it needs no free space next to the engine: a
 * 26-byte loader goes where the boot logo was (only the console's boot ROM
 * looks at the logo; the emulator does not), and copies the player from
 * unused padding somewhere in the ROM to RAM.
 */

export interface GbEngine {
  /** ROM bank the engine's routines live in. */
  bank: number
  /** Addresses (as the CPU sees them) of the engine's routines. */
  init: number
  /** Called with the song number in DE. */
  play: number
  update: number
}

export interface GbTrackRom {
  image: Uint8Array
  /** Offset in `image` of the 16-bit little-endian start-up song number. */
  songAt: number
}

const LOADER_AT = 0x108 // after the four logo bytes the emulator checks
const LOADER_END = 0x134
const PLAYER_AT = 0xde00 // work RAM the sound engines here leave alone
const STACK = 0xe000
const PREV = 0xdef0 // 1 while the "play" key is held, so one press starts one song
const HIGH = 0xdef1 // high nibble of the requested song
const WANTED = 0xdef2 // the requested song, kept across the engine's set-up call

type Item =
  | number
  | { label: string }
  | { jr: number; to: string } // relative jump: opcode, label
  | { abs: number; to: string } // jp/call with a label: opcode, label
  | { word: number; mark?: 'song' } // 16-bit operand

const word = (value: number, mark?: 'song'): Item => ({ word: value, mark })

function program(engine: GbEngine): Item[] {
  const waitForLine144 = (label: string, until: boolean): Item[] => [
    { label },
    0xf0, 0x44, //          ldh a,[LY]
    0xfe, 0x90, //          cp 144
    { jr: until ? 0x20 : 0x28, to: label }, // jr nz / jr z
  ]
  const readKeys = (select: number, into: number): Item[] => [
    0x3e, select, //        ld a,select
    0xe0, 0x00, //          ldh [P1],a
    0xf0, 0x00, 0xf0, 0x00, // ldh a,[P1] twice, to let the lines settle
    0x2f, //                cpl          a pressed key reads as 0
    0xe6, 0x0f, //          and $0f
    into, //                ld b,a / ld c,a
  ]
  // prettier-ignore
  return [
    0x31, word(STACK),          // ld sp,STACK
    0xaf,                       // xor a
    0xe0, 0x0f,                 // ldh [IF],a
    0xe0, 0xff,                 // ldh [IE],a         no interrupts: frames are timed by polling
    0xea, word(PREV),           // ld [PREV],a
    0xea, word(HIGH),           // ld [HIGH],a
    0x3e, 0x80, 0xe0, 0x40,     // ld a,$80; ldh [LCDC],a   screen on (blank) so the frame counter runs
    0x3e, engine.bank,          // ld a,bank
    0xea, word(0x2100),         // ld [$2100],a       map the engine's bank
    0xcd, word(engine.init),    // call init
    0x11, word(0, 'song'),      // ld de,song
    0xcd, word(engine.play),    // call play

    ...waitForLine144('frame', true),
    0xcd, word(engine.update),  // call update
    ...waitForLine144('blank', false),

    // Song requests: the d-pad carries four bits. B stores them as the high
    // half, A plays (high half | d-pad).
    ...readKeys(0x20, 0x47),    // d-pad  -> b
    ...readKeys(0x10, 0x4f),    // buttons -> c
    0xcb, 0x49,                 // bit 1,c            B held?
    { jr: 0x28, to: 'no_high' },
    0x78, 0xcb, 0x37,           // ld a,b; swap a
    0xea, word(HIGH),           // ld [HIGH],a
    { label: 'no_high' },
    0xcb, 0x41,                 // bit 0,c            A held?
    { jr: 0x20, to: 'play_held' },
    0xaf, 0xea, word(PREV),     // xor a; ld [PREV],a
    { abs: 0xc3, to: 'frame' }, // jp frame
    { label: 'play_held' },
    0xfa, word(PREV), 0xa7,     // ld a,[PREV]; and a
    { abs: 0xc2, to: 'frame' }, // jp nz,frame        already handled this press
    0x3c, 0xea, word(PREV),     // inc a; ld [PREV],a
    0xfa, word(HIGH), 0xb0,     // ld a,[HIGH]; or b
    0xea, word(WANTED),         // ld [WANTED],a
    // Stop everything first. Engines start only the channels the new song
    // uses, so without this the last song's other channels (its drums,
    // typically) would keep playing underneath.
    0xcd, word(engine.init),    // call init
    0xfa, word(WANTED),         // ld a,[WANTED]
    0x5f, 0x16, 0x00,           // ld e,a; ld d,0
    0xcd, word(engine.play),    // call play
    { abs: 0xc3, to: 'frame' }, // jp frame
  ]
}

const size = (item: Item) =>
  typeof item === 'number' ? 1 : 'label' in item ? 0 : 'jr' in item ? 2 : 'abs' in item ? 3 : 2

function assemble(items: Item[], origin: number): { bytes: Uint8Array; songAt: number } {
  const labels = new Map<string, number>()
  let at = origin
  for (const item of items) {
    if (typeof item === 'object' && 'label' in item) labels.set(item.label, at)
    at += size(item)
  }
  const bytes = new Uint8Array(at - origin)
  let songAt = -1
  at = 0
  for (const item of items) {
    if (typeof item === 'number') {
      bytes[at] = item
    } else if ('jr' in item) {
      bytes[at] = item.jr
      bytes[at + 1] = (labels.get(item.to)! - (origin + at + 2)) & 0xff
    } else if ('abs' in item) {
      const target = labels.get(item.to)!
      bytes.set([item.abs, target & 0xff, target >> 8], at)
    } else if ('word' in item) {
      bytes.set([item.word & 0xff, item.word >> 8], at)
      if (item.mark === 'song') songAt = at
    }
    at += size(item)
  }
  return { bytes, songAt }
}

/** Finds a run of filler bytes at the end of some ROM bank, big enough for `length` bytes. */
function findPadding(rom: Uint8Array, length: number): number {
  for (let end = rom.length; end >= 0x8000; end -= 0x4000) {
    const filler = rom[end - 1]
    if (filler !== 0x00 && filler !== 0xff) continue
    let free = true
    // One spare byte, so a table that happens to end in filler keeps its last entry.
    for (let i = end - length - 1; i < end && free; i++) free = rom[i] === filler
    if (free) return end - length
  }
  return -1
}

/** Returns a copy of the game that plays one song with `engine` instead of starting the game. */
export function installGbPlayer(rom: Uint8Array, engine: GbEngine): GbTrackRom | null {
  const player = assemble(program(engine), PLAYER_AT)
  const home = findPadding(rom, player.bytes.length)
  if (home < 0) return null
  const bank = home >> 14
  const address = 0x4000 + (home & 0x3fff)
  if (bank > 0xff) return null

  // prettier-ignore
  const loader = assemble([
    0xf3,                               // di
    0x3e, bank, 0xea, word(0x2100),     // ld a,bank; ld [$2100],a
    0x21, word(address),                // ld hl,player in ROM
    0x11, word(PLAYER_AT),              // ld de,player in RAM
    0x01, word(player.bytes.length),    // ld bc,length
    { label: 'copy' },
    0x2a, 0x12, 0x13, 0x0b,             // ld a,[hl+]; ld [de],a; inc de; dec bc
    0x78, 0xb1,                         // ld a,b; or c
    { jr: 0x20, to: 'copy' },           // jr nz,copy
    0xc3, word(PLAYER_AT),              // jp player
  ], LOADER_AT).bytes
  if (LOADER_AT + loader.length > LOADER_END) return null

  const image = rom.slice()
  image.set([0x00, 0xc3, LOADER_AT & 0xff, LOADER_AT >> 8], 0x100) // nop; jp loader
  image.set(loader, LOADER_AT)
  image.set(player.bytes, home)
  return { image, songAt: home + player.songAt }
}

/** Keypad steps for asking the running player for a song (see the request code above). */
export function gbRequest(song: number) {
  const dpad = ['right', 'left', 'up', 'down']
  const nibble = (value: number) => dpad.filter((_, bit) => value & (1 << bit))
  return [
    { hold: nibble(song >> 4), tap: 'b' },
    { hold: nibble(song & 0x0f), tap: 'a' },
  ]
}
