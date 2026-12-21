import { describe, expect, it } from 'vitest'
import { gbRequest, installGbPlayer } from './gbPlayer'

const engine = { bank: 0x3a, init: 0x4000, play: 0x4b30, update: 0x405c }

function rom(): Uint8Array {
  const data = new Uint8Array(0x10000).fill(0x5a) // four banks of "game"
  data.fill(0x00, 0xff00) // padding at the end of the last bank
  return data
}

describe('installGbPlayer', () => {
  const original = rom()
  const { image, songAt } = installGbPlayer(original, engine)!

  it('points the entry at a loader that fits where the logo was', () => {
    expect([...image.slice(0x100, 0x104)]).toEqual([0x00, 0xc3, 0x08, 0x01])
    expect(image[0x108]).toBe(0xf3) // di
    expect([...image.slice(0x104, 0x108)]).toEqual([...original.slice(0x104, 0x108)])
    expect([...image.slice(0x134, 0x150)]).toEqual([...original.slice(0x134, 0x150)])
  })

  it('ends the loader with a jump to the player in RAM', () => {
    const loader = image.slice(0x108, 0x134)
    const jump = loader.findIndex((b, i) => b === 0xc3 && loader[i + 1] === 0x00 && loader[i + 2] === 0xde)
    expect(jump).toBeGreaterThan(0)
  })

  it('stores the player in padding and leaves the rest of the game alone', () => {
    const start = image.findIndex((b, i) => i >= 0xff00 && b !== 0)
    expect(start).toBeGreaterThan(0xff00)
    expect([...image.slice(0x150, 0xff00)]).toEqual([...original.slice(0x150, 0xff00)])
    // The start-up song number is the operand of `ld de,nn`, followed by `call play`.
    expect(image[songAt - 1]).toBe(0x11)
    expect([...image.slice(songAt + 2, songAt + 5)]).toEqual([0xcd, 0x30, 0x4b])
  })

  it('resets the engine before starting a requested song, so the last song leaves nothing playing', () => {
    const start = image.findIndex((b, i) => i >= 0xff00 && b !== 0)
    const player = [...image.slice(start)]
    const calls = (address: number) =>
      player.flatMap((b, i) => (b === 0xcd && player[i + 1] === (address & 0xff) && player[i + 2] === address >> 8 ? [i] : []))
    const inits = calls(engine.init)
    const plays = calls(engine.play)
    expect(inits).toHaveLength(2) // at start-up, and before each requested song
    expect(plays).toHaveLength(2)
    expect(inits[1]).toBeLessThan(plays[1])
    expect(inits[1]).toBeGreaterThan(plays[0])
  })

  it('refuses a game with no padding to hold the player', () => {
    expect(installGbPlayer(new Uint8Array(0x10000).fill(0x5a), engine)).toBeNull()
  })
})

describe('gbRequest', () => {
  it('sends the high half with B and plays with A', () => {
    expect(gbRequest(0x2b)).toEqual([
      { hold: ['left'], tap: 'b' }, // 0x2
      { hold: ['right', 'left', 'down'], tap: 'a' }, // 0xb
    ])
  })
})
