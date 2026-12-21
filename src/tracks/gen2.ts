/**
 * Track support for the sound engine of Pokémon Gold, Silver and Crystal.
 *
 * Game Boy games have no shared sound engine, so each engine gets a module
 * like this one: recognise the engine by its code, and report where its
 * set-up, play and update routines and its song table are. The routines are
 * found by pattern, not fixed addresses, so every revision and language of
 * the three games is covered.
 */
import type { TrackPlan } from './plan'
import { gbRequest, installGbPlayer, type GbEngine } from './gbPlayer'

const X = -1 // matches any byte

// _PlayMusic: call MusicOff; ld hl,wMusicID; ld [hl],e; inc hl; ld [hl],d;
//             ld hl,Music; add hl,de (x3); ld a,[hli]; ld [wMusicBank],a; ld e,[hl]; inc hl; ld d,[hl]; call
const PLAY = [0xcd, X, X, 0x21, X, X, 0x73, 0x23, 0x72, 0x21, X, X, 0x19, 0x19, 0x19, 0x2a, 0xea, X, X, 0x5e, 0x23, 0x56, 0xcd]
// _InitSound: push hl,de,bc,af; call MusicOff; ld hl,rNR50; xor a; ld [hli],a (x2); ld a,$80; ld [hli],a
const INIT = [0xe5, 0xd5, 0xc5, 0xf5, 0xcd, X, X, 0x21, 0x24, 0xff, 0xaf, 0x22, 0x22, 0x3e, 0x80, 0x22]
// _UpdateSound: ld a,[wMusicPlaying]; and a; ret z; xor a; ld [wCurChannel],a; ld [wSoundOutput],a; ld bc,wChannel1
const UPDATE = [0xfa, X, X, 0xa7, 0xc8, 0xaf, 0xea, X, X, 0xea, X, X, 0x01]

function find(rom: Uint8Array, pattern: number[], from: number, to: number): number {
  const last = Math.min(to, rom.length) - pattern.length
  for (let at = from; at <= last; at++) {
    if (pattern.every((byte, i) => byte === X || rom[at + i] === byte)) return at
  }
  return -1
}

const SECONDS_ON_AIR = 150

export function planGen2(rom: Uint8Array): TrackPlan | null {
  const playAt = find(rom, PLAY, 0x4000, rom.length)
  if (playAt < 0) return null
  const bank = playAt >> 14
  const base = bank << 14
  const initAt = find(rom, INIT, base, base + 0x4000)
  const updateAt = find(rom, UPDATE, base, base + 0x4000)
  if (initAt < 0 || updateAt < 0) return null
  const address = (offset: number) => 0x4000 + (offset & 0x3fff)
  const engine: GbEngine = { bank, init: address(initAt), play: address(playAt), update: address(updateAt) }

  // The song table: three bytes per song (bank, address). Song 0 is "no music".
  const table = base + ((rom[playAt + 10] | (rom[playAt + 11] << 8)) - 0x4000)
  const banks = rom.length >> 14
  const songs: number[] = []
  const seen = new Set<number>()
  for (let song = 1; song < 256; song++) {
    const entry = table + song * 3
    const songBank = rom[entry]
    const songAddress = rom[entry + 1] | (rom[entry + 2] << 8)
    if (songBank >= banks || songAddress < 0x4000 || songAddress >= 0x8000) break
    const header = (songBank << 14) + (songAddress - 0x4000)
    if ((rom[header] & 0x3f) > 3) break // music starts on channels 1-4; anything else is not a song
    if (seen.has(header)) continue
    seen.add(header)
    songs.push(song)
  }
  if (!songs.length) return null

  const player = installGbPlayer(rom, engine)
  if (!player) return null
  return {
    engine: 'Gold / Silver / Crystal',
    // Song lengths are not worked out for this engine yet: each gets a fixed
    // slot, and one that ends early is skipped when it falls silent.
    tracks: songs.map((song) => ({ song, seconds: 0, loops: true, slot: SECONDS_ON_AIR })),
    image: player.image,
    songAt: player.songAt,
    songBytes: 2,
    request: gbRequest,
  }
}
