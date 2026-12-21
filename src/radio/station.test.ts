import { describe, expect, it } from 'vitest'
import { airtime } from './station'

describe('airtime', () => {
  it('plays a looping song twice', () => {
    expect(airtime({ song: 1, seconds: 60, loops: true })).toBe(120)
  })
  it('keeps a short loop on air for at least 45 seconds', () => {
    expect(airtime({ song: 1, seconds: 12, loops: true })).toBe(45)
  })
  it('caps the second pass at three minutes but always finishes the first', () => {
    expect(airtime({ song: 1, seconds: 100, loops: true })).toBe(180)
    expect(airtime({ song: 1, seconds: 250, loops: true })).toBe(265)
  })
  it('plays a song with an ending once', () => {
    expect(airtime({ song: 1, seconds: 20, loops: false })).toBe(21.5)
  })
})
