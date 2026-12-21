// Development only: reads the cartridge into .cache/ (git-ignored) so the song
// finder can be tested without re-reading the cartridge every time.
// Only for cartridges you own; never commit or share the file.
import { mkdirSync, writeFileSync } from 'node:fs'
import { crc32, sameCartridge } from '@epilogue/opsdk'
import { openNodeSerial } from '@epilogue/opsdk/node'

const op = await openNodeSerial(process.argv[2] ? { path: process.argv[2] } : {})
try {
  let cart
  for (let attempt = 0; attempt < 10 && !cart?.headerValid; attempt++) {
    cart = await op.cartStatus()
    if (!cart.headerValid) await new Promise((r) => setTimeout(r, 1000))
  }
  if (!cart.headerValid) throw new Error('No readable cartridge.')
  const rom = new Uint8Array(cart.romSize)
  const chunk = 256 * 1024
  for (let offset = 0; offset < cart.romSize; offset += chunk) {
    const length = Math.min(chunk, cart.romSize - offset)
    rom.set(await op.readRom(cart, { offset, length }), offset)
    process.stdout.write(`\r${Math.round(((offset + length) / cart.romSize) * 100)}%`)
  }
  const now = await op.cartStatus()
  if (!now.headerValid || !sameCartridge(cart, now)) throw new Error('The cartridge changed during the read.')
  const ok = crc32(rom) === (await op.romCrc32(cart))
  console.log(ok ? '  read cleanly' : '  CRC MISMATCH')
  if (!ok) process.exit(1)
  mkdirSync('.cache', { recursive: true })
  const gba = rom[0xb2] === 0x96
  const name = gba ? rom.slice(0xac, 0xb0) : rom.slice(0x134, 0x143).filter((b) => b)
  const code = String.fromCharCode(...name).replace(/[^A-Z0-9]/g, '_')
  writeFileSync(`.cache/${code}.bin`, rom)
  console.log(`.cache/${code}.bin`, rom.length, 'bytes')
} finally {
  await op.close()
}
