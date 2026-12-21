import { describe, expect, it } from 'vitest'
import { gbaChecksum, gbChecksum, parseHeader } from './header'

const ascii = (s: string) => new TextEncoder().encode(s)

function gbRom(title: string, cgbFlag = 0, code = ''): Uint8Array {
  const rom = new Uint8Array(0x8000)
  rom.set(ascii(title), 0x134)
  if (code) rom.set(ascii(code), 0x13f)
  if (cgbFlag) rom[0x143] = cgbFlag
  rom[0x14d] = gbChecksum(rom)
  return rom
}

function gbaRom(title: string, code: string): Uint8Array {
  const rom = new Uint8Array(0x1000)
  rom.set(ascii(title), 0xa0)
  rom.set(ascii(code), 0xac)
  rom.set(ascii('01'), 0xb0)
  rom[0xb2] = 0x96
  rom[0xbd] = gbaChecksum(rom)
  return rom
}

describe('parseHeader', () => {
  it('reads an original Game Boy header with a full 16-byte title', () => {
    const info = parseHeader(gbRom('SIXTEEN CHARS OK'))
    expect(info).toMatchObject({ system: 'GB', title: 'SIXTEEN CHARS OK', code: '', headerOk: true, extension: 'gb' })
  })

  it('reads a Game Boy Color header and splits off the game code', () => {
    const info = parseHeader(gbRom('COLOR GAME', 0xc0, 'ABCE'))
    expect(info).toMatchObject({ system: 'GBC', title: 'COLOR GAME', code: 'ABCE', extension: 'gbc' })
  })

  it('keeps a 15-character title on a Color game without a game code', () => {
    const info = parseHeader(gbRom('FIFTEEN CHARS !', 0x80))
    expect(info).toMatchObject({ system: 'GBC', title: 'FIFTEEN CHARS !', code: '' })
  })

  it('reads a Game Boy Advance header', () => {
    const info = parseHeader(gbaRom('ADVANCE GAME', 'AXVE'))
    expect(info).toMatchObject({ system: 'GBA', title: 'ADVANCE GAME', code: 'AXVE', headerOk: true, extension: 'gba' })
  })

  it('flags a header whose checksum does not match', () => {
    const rom = gbRom('BAD READ')
    rom[0x134] ^= 0x01
    expect(parseHeader(rom)?.headerOk).toBe(false)
  })

  it('does not mistake a Game Boy game with 0x96 at 0xB2 for an Advance game', () => {
    const rom = gbRom('TRICKY')
    rom[0xb2] = 0x96
    expect(parseHeader(rom)?.system).toBe('GB')
  })

  it('returns null for data too short to hold a header', () => {
    expect(parseHeader(new Uint8Array(64))).toBeNull()
  })
})
