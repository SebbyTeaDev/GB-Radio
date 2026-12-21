import { describe, expect, it } from 'vitest'
import { installTrackPlayer, listSongs, pickMusic, type Mp2kEngine } from './mp2k'

const BASE = 0x08000000

/** A made-up ROM with a song table at 0x100 and three songs. */
function fixture() {
  const rom = new Uint8Array(0x1000)
  const view = new DataView(rom.buffer)
  const song = (index: number, header: number, player: number, tracks: number[][]) => {
    view.setUint32(0x100 + index * 8, BASE + header, true)
    view.setUint16(0x100 + index * 8 + 4, player, true)
    rom[header] = tracks.length
    view.setUint32(header + 4, BASE + 0x800, true) // instrument set
    tracks.forEach((bytes, t) => {
      const at = header + 0x40 + t * 0x20
      view.setUint32(header + 8 + t * 4, BASE + at, true)
      rom.set(bytes, at)
    })
  }
  const goto = [0xb2, 0x00, 0x03, 0x00, 0x08]
  // Song 0: music. Tempo 60 (0xBB 30), 24 beats of waiting (0xB0 = 96 ticks = 4 beats, six times), then loop.
  song(0, 0x200, 0, [
    [0xbb, 30, 0xb0, 0xb0, 0xb0, 0xb0, 0xb0, 0xb0, ...goto, 0xb1],
    [0xb0, ...goto, 0xb1],
  ])
  // Song 1: a sound effect on another player: one beat at the default 150 bpm, then ends.
  song(1, 0x400, 1, [[0x98, 0xb1]])
  // Song 2: a short jingle on the music player.
  song(2, 0x600, 0, [[0xbb, 30, 0xb0, 0xb1]])
  const engine: Mp2kEngine = { init: 0x10, main: 0x20, vsync: 0x30, selectSong: 0x40, songTable: 0x100, songCount: 3 }
  return { rom, engine }
}

describe('listSongs', () => {
  const { rom, engine } = fixture()
  const songs = listSongs(rom, engine)

  it('measures a looping song up to its loop point', () => {
    expect(songs[0]).toMatchObject({ index: 0, tracks: 2, player: 0, loops: true })
    expect(songs[0].seconds).toBeCloseTo(24) // 24 beats at 60 bpm
  })

  it('reads a one-shot song at the default tempo', () => {
    expect(songs[1]).toMatchObject({ index: 1, player: 1, loops: false })
    expect(songs[1].seconds).toBeCloseTo(0.4) // one beat at 150 bpm
  })

  it('keeps only music long enough to be a track', () => {
    expect(pickMusic(songs).map((s) => s.index)).toEqual([0])
  })
})

describe('installTrackPlayer', () => {
  const { rom, engine } = fixture()
  const player = installTrackPlayer(rom, engine)!
  const view = new DataView(player.image.buffer)

  it('leaves the game untouched apart from its first instruction', () => {
    expect(player.image.slice(4, rom.length)).toEqual(rom.slice(4))
  })

  it('jumps from the entry point to the appended player', () => {
    // b 0x1000 from address 0: offset (0x1000 - 8) / 4
    expect(view.getUint32(0, true)).toBe(0xea0003fe)
    expect(view.getUint32(0x1000, true)).toBe(0xe3a04000)
  })

  it('stores the engine functions as Thumb addresses and the song number at songAt', () => {
    const words = Array.from({ length: 7 }, (_, i) => view.getUint32(player.image.length - 28 + i * 4, true))
    expect(words).toEqual([BASE + 0x11, BASE + 0x41, BASE + 0x21, BASE + 0x31, 0, 0x03007ffc, 0x03007ff8])
    expect(player.songAt).toBe(player.image.length - 12)
  })
})
