export type System = 'GB' | 'GBC' | 'GBA'

export interface CartInfo {
  system: System
  /** Internal title from the cartridge header, trimmed. */
  title: string
  /** Four-letter game code (all GBA games, later GBC games), else ''. */
  code: string
  /** True when the header's own checksum matches its bytes. */
  headerOk: boolean
  /** File extension an emulator expects for this game. */
  extension: 'gb' | 'gbc' | 'gba'
}

const GBA_FIXED = 0x96

/** Reads the internal header of a Game Boy, Game Boy Color or Game Boy Advance game. */
export function parseHeader(rom: Uint8Array): CartInfo | null {
  if (looksLikeGba(rom)) return parseGba(rom)
  if (rom.length >= 0x150) return parseGb(rom)
  return null
}

function looksLikeGba(rom: Uint8Array): boolean {
  if (rom.length < 0xc0 || rom[0xb2] !== GBA_FIXED) return false
  // A GB game could have 0x96 at 0xB2 by chance; its own checksum settles it.
  return gbaChecksum(rom) === rom[0xbd] || !(rom.length >= 0x150 && gbChecksum(rom) === rom[0x14d])
}

function parseGba(rom: Uint8Array): CartInfo {
  return {
    system: 'GBA',
    title: text(rom, 0xa0, 12),
    code: text(rom, 0xac, 4),
    headerOk: gbaChecksum(rom) === rom[0xbd],
    extension: 'gba',
  }
}

function parseGb(rom: Uint8Array): CartInfo {
  const cgbFlag = rom[0x143]
  const color = cgbFlag === 0x80 || cgbFlag === 0xc0
  // Color-era headers shorten the title to make room for a game code and the CGB flag.
  const code = color ? text(rom, 0x13f, 4) : ''
  const hasCode = /^[A-Z0-9]{4}$/.test(code)
  return {
    system: color ? 'GBC' : 'GB',
    title: text(rom, 0x134, color ? (hasCode ? 11 : 15) : 16),
    code: hasCode ? code : '',
    headerOk: gbChecksum(rom) === rom[0x14d],
    extension: color ? 'gbc' : 'gb',
  }
}

export function gbChecksum(rom: Uint8Array): number {
  let sum = 0
  for (let i = 0x134; i <= 0x14c; i++) sum = (sum - rom[i] - 1) & 0xff
  return sum
}

export function gbaChecksum(rom: Uint8Array): number {
  let sum = 0
  for (let i = 0xa0; i <= 0xbc; i++) sum = (sum - rom[i]) & 0xff
  return (sum - 0x19) & 0xff
}

function text(rom: Uint8Array, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    const byte = rom[offset + i]
    if (byte === 0) break
    out += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : ' '
  }
  return out.replace(/\s+/g, ' ').trim()
}
