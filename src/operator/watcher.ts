import {
  Operator,
  OpsdkError,
  HostError,
  Device,
  Op,
  PROTOCOL_VERSION,
  Platform,
  Status,
  isStatus,
  statusText,
  USB_VENDOR_ID,
  crc32,
  sameCartridge,
  type Cartridge,
} from '@epilogue/opsdk'

export type WatcherEvent =
  | { type: 'connected'; serial: string; firmware: string }
  | { type: 'disconnected'; reason: string }
  | { type: 'empty' }
  | { type: 'unreadable' }
  | { type: 'reading'; cart: Cartridge; done: number; total: number }
  | { type: 'rom'; cart: Cartridge; rom: Uint8Array }
  | { type: 'error'; message: string }

type Listener = (event: WatcherEvent) => void

/**
 * The only Operator calls this app may make. None of them writes to the
 * cartridge: the save, the clock and the rest of the SDK's write calls are
 * out of reach by type, so no code path here can change a cartridge.
 */
type Reader = Pick<Operator, 'info' | 'cartStatus' | 'sessionBegin' | 'sessionEnd' | 'readRom' | 'romCrc32' | 'close'>

const POLL_MS = 1000
const CHUNK = 256 * 1024
/** Bad slot checks in a row before a cartridge counts as removed. */
const MISSES_BEFORE_REMOVED = 4
const CHUNK_ATTEMPTS = 3
const READ_ATTEMPTS = 2
const READ_FAILURES_BEFORE_WAITING = 3
/** The largest Game Boy Advance cartridge is 32 MB. Anything claiming more is not read. */
const MAX_ROM_BYTES = 64 * 1024 * 1024

/**
 * Keeps one Operator open, polls its slot and reads each newly inserted
 * cartridge into memory. The game bytes are never written to disk.
 */
export class OperatorWatcher {
  private op: Reader | null = null
  private slot: 'unknown' | 'empty' | 'unreadable' | 'cart' = 'unknown'
  private cart: Cartridge | null = null
  private misses = 0
  private failures = 0
  private connecting = false
  private running = false
  private listeners = new Set<Listener>()

  constructor() {
    const usb = (navigator as any).usb
    usb?.addEventListener?.('connect', () => {
      if (!this.op) void this.connect(false)
    })
  }

  on(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get connected(): boolean {
    return this.op !== null
  }

  static get supported(): boolean {
    return 'usb' in navigator || 'serial' in navigator
  }

  /**
   * Opens an Operator. Without `interactive` only a device the user granted
   * before is opened, so this can run on page load and on replug. With it,
   * the browser's device picker is shown (needs a click).
   */
  async connect(interactive: boolean): Promise<boolean> {
    if (this.op) return true
    if (this.connecting) return false // one attempt at a time: two would fight over the device
    this.connecting = true
    let op: Reader | null = null
    try {
      op = (await this.openGranted()) ?? (interactive ? await this.openWithPicker() : null)
      if (!op) return false
      const info = await op.info() // fails with UNKNOWN_COMMAND on firmware without the SDK
      if (info.deviceId !== Device.GB_OPERATOR) throw new Error(NOT_GB)
      if (
        info.protocolVersion !== PROTOCOL_VERSION ||
        ![Op.CART_STATUS, Op.SESSION_BEGIN, Op.ROM_READ, Op.ROM_CRC32].every((o) => info.has(o))
      ) {
        throw new Error(OLD_FIRMWARE)
      }
      this.op = op
      this.emit({ type: 'connected', serial: info.serial, firmware: info.appVersion.join('.') })
      void this.loop()
      return true
    } catch (error) {
      await op?.close().catch(() => {})
      this.emit({ type: 'error', message: isPickerDismissed(error) ? NOT_CHOSEN : describe(error) })
      return false
    } finally {
      this.connecting = false
    }
  }

  private async openGranted(): Promise<Reader | null> {
    const usb = (navigator as any).usb
    const devices: any[] = (await usb?.getDevices?.()) ?? []
    const device = devices.find((d) => d.vendorId === USB_VENDOR_ID)
    if (device) {
      try {
        return await Operator.openUsbDevice(device)
      } catch (error) {
        if (!isUnavailable(error)) throw error
      }
    }
    const serial = (navigator as any).serial
    const ports: any[] = (await serial?.getPorts?.()) ?? []
    const port = ports.find((p) => p.getInfo?.().usbVendorId === USB_VENDOR_ID)
    return port ? Operator.openPort(port) : null
  }

  private async openWithPicker(): Promise<Reader> {
    try {
      return await Operator.requestUsbDevice()
    } catch (error) {
      // Older firmware has no WebUSB interface; the serial port still works.
      if (!isUnavailable(error)) throw error
      return Operator.requestPort()
    }
  }

  private async loop(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      while (this.op) {
        try {
          await this.poll(this.op)
        } catch (error) {
          // The Operator answered, with a complaint about the cartridge: that
          // is not a lost connection. Say so and keep watching the slot.
          if (!isCartridgeProblem(error)) throw error
          this.emit({ type: 'error', message: `The cartridge did not read (${describe(error)}). Clean the contacts and reseat it.` })
        }
        await sleep(POLL_MS)
      }
    } catch (error) {
      await this.drop(describe(error))
    } finally {
      this.running = false
    }
  }

  private async poll(op: Reader): Promise<void> {
    const status = await op.cartStatus()
    const readable =
      status.headerValid && (status.platform === Platform.GB || status.platform === Platform.GBA)

    if (!readable) {
      // Old contacts make single checks fail now and then. A cartridge that is
      // on air is only taken off after several bad checks in a row.
      if (this.slot === 'cart' && ++this.misses < MISSES_BEFORE_REMOVED) return
      this.misses = 0
      const next = status.platform === Platform.EMPTY ? 'empty' : 'unreadable'
      if (next !== this.slot) {
        this.slot = next
        this.cart = null
        this.emit({ type: next })
      }
      return
    }
    this.misses = 0

    // Same cartridge as last poll: already on air (or already failed to read).
    if (this.slot === 'cart' && this.cart && sameCartridge(this.cart, status)) return
    this.slot = 'cart'
    this.cart = status

    try {
      const rom = await this.readGame(op)
      if (rom) this.emit({ type: 'rom', cart: status, rom })
      this.failures = 0
    } catch (error) {
      if (error instanceof CartridgeChanged) {
        this.slot = 'unknown' // pulled mid-read: look again on the next poll
        this.cart = null
      } else if (isCartridgeProblem(error)) {
        // Try the read again on the next poll, a few times. After that, wait
        // for the cartridge to be reseated instead of retrying forever.
        if (++this.failures < READ_FAILURES_BEFORE_WAITING) {
          this.slot = 'unknown'
          this.cart = null
        } else {
          this.failures = 0
        }
        throw error
      } else {
        throw error
      }
    }
  }

  /**
   * Reads the whole game, verifying it against the Operator's own CRC-32.
   * A flaky contact is expected: a chunk that fails is read again, and a
   * whole read whose checksum is wrong is repeated once before giving up.
   */
  private async readGame(op: Reader): Promise<Uint8Array | null> {
    for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
      const cart = await op.sessionBegin()
      let rom: Uint8Array
      let clean: boolean
      try {
        if (!(cart.romSize > 0 && cart.romSize <= MAX_ROM_BYTES)) {
          throw new Error(`The cartridge reports an impossible size (${cart.romSize} bytes).`)
        }
        rom = new Uint8Array(cart.romSize)
        for (let offset = 0; offset < cart.romSize; offset += CHUNK) {
          const length = Math.min(CHUNK, cart.romSize - offset)
          rom.set(await this.readChunk(op, cart, offset, length), offset)
          if (!(await this.stillThere(op, cart))) throw new CartridgeChanged()
          this.emit({ type: 'reading', cart, done: offset + length, total: cart.romSize })
        }
        clean = crc32(rom) === (await op.romCrc32(cart))
      } catch (error) {
        await op.sessionEnd().catch(() => {})
        throw error
      }
      await op.sessionEnd().catch(() => {})
      if (clean) return rom
    }
    // No further retries: reseating the cartridge changes the slot status and triggers a new read.
    this.emit({
      type: 'error',
      message: 'The game did not read cleanly. Clean the contacts and reseat the cartridge.',
    })
    return null
  }

  /** Reads one range, again if the Operator reports a bad contact. */
  private async readChunk(op: Reader, cart: Cartridge, offset: number, length: number): Promise<Uint8Array> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await op.readRom(cart, { offset, length })
      } catch (error) {
        if (!isCartridgeProblem(error) || attempt >= CHUNK_ATTEMPTS) throw error
        await sleep(300)
      }
    }
  }

  /** True unless the cartridge is gone or different on several checks in a row. */
  private async stillThere(op: Reader, cart: Cartridge): Promise<boolean> {
    for (let check = 1; check <= MISSES_BEFORE_REMOVED; check++) {
      const now = await op.cartStatus()
      if (now.headerValid && sameCartridge(cart, now)) return true
      await sleep(250)
    }
    return false
  }

  private async drop(reason: string): Promise<void> {
    const op = this.op
    this.op = null
    this.slot = 'unknown'
    this.cart = null
    this.misses = 0
    await op?.close().catch(() => {})
    this.emit({ type: 'disconnected', reason })
  }

  private emit(event: WatcherEvent): void {
    for (const listener of this.listeners) listener(event)
  }
}

class CartridgeChanged extends Error {}

/**
 * True when the Operator itself reported the failure (bad contact, no
 * cartridge, cartridge error), as opposed to the connection to it failing.
 */
function isCartridgeProblem(error: unknown): boolean {
  return (
    error instanceof OpsdkError &&
    [Status.NO_CARTRIDGE, Status.CART_UNSTABLE, Status.CART_ERROR, Status.NO_SESSION, Status.ABORTED].some(
      (status) => error.status === status,
    )
  )
}

const OLD_FIRMWARE =
  'This Operator needs a firmware update. Open Playback, install the update it offers (10.1.0 or newer), close Playback, then connect again.'
const NOT_GB = 'That is not a GB Operator. GB Radio plays Game Boy and Game Boy Advance cartridges.'
const NOT_CHOSEN =
  'No Operator was chosen. If it was not in the list, the computer is not seeing it: close Playback, try another USB port or cable, and plug it in directly rather than through a hub.'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function isUnavailable(error: unknown): boolean {
  return error instanceof OpsdkError && error.code === HostError.UNAVAILABLE
}

function isPickerDismissed(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'AbortError')
}

function describe(error: unknown): string {
  if (isStatus(error, Status.UNKNOWN_COMMAND)) return OLD_FIRMWARE
  if (error instanceof OpsdkError && error.status != null) return statusText(error.status)
  if (error instanceof OpsdkError && error.code === HostError.NO_DEVICE) return 'No Operator found.'
  if (error instanceof OpsdkError && error.code === HostError.TIMEOUT) {
    return 'The Operator did not answer. Close Playback, unplug the Operator, plug it back in and connect again.'
  }
  if (error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'InvalidStateError')) {
    return 'Could not open the Operator. Something else is using it: close Playback and any other GB Radio window or tab. GB Radio will connect by itself once it is free.'
  }
  if (error instanceof DOMException && error.name === 'NetworkError') {
    return 'Could not open the Operator. Something else is using it: close Playback and any other GB Radio window or tab. GB Radio will connect by itself once it is free.'
  }
  return error instanceof Error ? error.message : String(error)
}
