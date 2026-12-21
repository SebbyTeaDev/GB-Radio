import { OpsdkError, Platform, Status, crc32, type Cartridge } from '@epilogue/opsdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OperatorWatcher, type WatcherEvent } from './watcher'

const SIZE = 2 * 1024 * 1024
const rom = new Uint8Array(SIZE).map((_, i) => (i * 31) & 0xff)

const cart = (ok: boolean): Cartridge =>
  ({
    platform: ok ? Platform.GBA : Platform.EMPTY,
    headerValid: ok,
    checksumValid: true,
    romSize: SIZE,
    saveSize: 0,
    flashcart: false,
    counterfeit: false,
    saveChipType: 0,
    saveChip: 0,
    revision: 0,
    region: 0,
    headerBytes: new Uint8Array(7),
    typeByte: 0x30,
    raw: new Uint8Array(512),
  }) as Cartridge

/** A stand-in Operator whose slot checks and reads fail when the test says so. */
function fakeOperator(faults: { status?: () => boolean; read?: () => boolean; begin?: () => boolean }) {
  return {
    info: async () => ({}),
    cartStatus: async () => cart(!faults.status?.()),
    sessionBegin: async () => {
      if (faults.begin?.()) throw new OpsdkError('no cartridge', { status: Status.NO_CARTRIDGE })
      return cart(true)
    },
    sessionEnd: async () => {},
    readRom: async (_cart: Cartridge, { offset, length }: { offset: number; length: number }) => {
      if (faults.read?.()) throw new OpsdkError('unstable', { status: Status.CART_UNSTABLE })
      return rom.subarray(offset, offset + length)
    },
    romCrc32: async () => crc32(rom),
    close: async () => {},
  }
}

/** Starts a watcher on a fake Operator and collects what it reports. */
function watch(operator: ReturnType<typeof fakeOperator>) {
  const watcher = new OperatorWatcher()
  const events: WatcherEvent[] = []
  watcher.on((event) => events.push(event))
  const internals = watcher as unknown as { op: unknown; loop(): Promise<void> }
  internals.op = operator
  void internals.loop()
  const types = () => events.map((event) => event.type).filter((type, i, all) => type !== all[i - 1])
  return { events, types, stop: () => (internals.op = null) }
}

/** Every `n`th call is a fault. */
const every = (n: number) => {
  let calls = 0
  return () => ++calls % n === 0
}

describe('OperatorWatcher with a flaky cartridge', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('finishes a read despite failed slot checks and failed chunks', async () => {
    const { events, types, stop } = watch(fakeOperator({ status: every(3), read: every(2) }))
    await vi.advanceTimersByTimeAsync(30_000)
    stop()
    const done = events.find((event) => event.type === 'rom')
    expect(done).toBeDefined()
    expect(crc32((done as Extract<WatcherEvent, { type: 'rom' }>).rom)).toBe(crc32(rom))
    expect(types()).not.toContain('disconnected')
  })

  it('keeps a cartridge on air through isolated bad checks', async () => {
    let onAir = false
    let calls = 0
    const { types, stop } = watch(fakeOperator({ status: () => onAir && ++calls % 2 === 0 }))
    await vi.advanceTimersByTimeAsync(5_000)
    onAir = true
    await vi.advanceTimersByTimeAsync(30_000)
    stop()
    expect(types()).toEqual(['reading', 'rom'])
  })

  it('takes the cartridge off air once it is really gone', async () => {
    let gone = false
    const { types, stop } = watch(fakeOperator({ status: () => gone }))
    await vi.advanceTimersByTimeAsync(5_000)
    gone = true
    await vi.advanceTimersByTimeAsync(10_000)
    stop()
    expect(types()).toEqual(['reading', 'rom', 'empty'])
  })

  it('reports a cartridge that will not read as a cartridge problem, not a lost connection', async () => {
    const { types, stop } = watch(fakeOperator({ begin: () => true }))
    await vi.advanceTimersByTimeAsync(20_000)
    stop()
    expect(types()).toContain('error')
    expect(types()).not.toContain('disconnected')
    expect(types()).not.toContain('rom')
  })
})
