// Checks the Operator from Node: firmware, SDK support and what is in the slot.
// Run with: npm run check   (close Playback and the GB Radio tab first)
import { Device, Op, Platform, PROTOCOL_VERSION } from '@epilogue/opsdk'
import { openNodeSerial } from '@epilogue/opsdk/node'

// A port can be given as an argument (npm run check -- COM4) when auto-detection misses it.
const op = await openNodeSerial(process.argv[2] ? { path: process.argv[2] } : {})
try {
  const info = await op.info()
  console.log(`Device    : ${info.deviceId === Device.GB_OPERATOR ? 'GB Operator' : `device ${info.deviceId}`}`)
  console.log(`Firmware  : ${info.appVersion.join('.')}  (SDK protocol ${info.protocolVersion}, need ${PROTOCOL_VERSION})`)
  console.log(`Can read  : ${[Op.CART_STATUS, Op.SESSION_BEGIN, Op.ROM_READ, Op.ROM_CRC32].every((o) => info.has(o))}`)

  const cart = await op.cartStatus()
  const platform = Object.entries(Platform).find(([, v]) => v === cart.platform)?.[0] ?? cart.platform
  console.log(`Slot      : ${platform}, header ${cart.headerValid ? 'valid' : 'not readable'}`)
  if (cart.headerValid) {
    console.log(`Game size : ${cart.romSize / 1024} KiB, save ${cart.saveSize} bytes`)
    const head = await op.readRom(cart, { offset: 0, length: 512 })
    const at = cart.platform === Platform.GBA ? [0xa0, 12] : [0x134, 16]
    const title = String.fromCharCode(...head.slice(at[0], at[0] + at[1]).filter((b) => b >= 0x20 && b < 0x7f))
    console.log(`Title     : ${title}`)
  }
} finally {
  await op.close()
}
