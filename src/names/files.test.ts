import { describe, expect, it } from 'vitest'
import { allNameFiles, findNames } from './index'

const entries = Object.entries(allNameFiles)

describe('the files in names/', () => {
  it('exist', () => expect(entries.length).toBeGreaterThan(0))

  it.each(entries)('%s is well formed', (_path, file) => {
    expect(typeof file.game).toBe('string')
    expect(file.game.length).toBeGreaterThan(0)
    expect((file.codes?.length ?? 0) + (file.titles?.length ?? 0)).toBeGreaterThan(0)
    for (const code of file.codes ?? []) expect(code).toMatch(/^[A-Z0-9]{3}$/)
    const tracks = Object.entries(file.tracks)
    expect(tracks.length).toBeGreaterThan(0)
    for (const [song, name] of tracks) {
      expect(song).toMatch(/^\d+$/)
      expect(typeof name).toBe('string')
      expect(name.trim()).toBe(name)
      expect(name.length).toBeGreaterThan(0)
      expect(name.length).toBeLessThanOrEqual(80)
    }
  })

  it('never claim the same game twice', () => {
    const keys = entries.flatMap(([, file]) => [...(file.codes ?? []), ...(file.titles ?? [])])
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('findNames', () => {
  const info = { system: 'GBA', title: 'POKEMON FIRE', code: 'BPRE', headerOk: true, extension: 'gba' } as const

  it('finds a game by the first three letters of its code, whatever the region', () => {
    expect(findNames(info)?.get(314)).toBe('Pewter')
    expect(findNames({ ...info, code: 'BPRJ' })?.get(314)).toBe('Pewter')
  })

  it('returns null for a game without a file', () => {
    expect(findNames({ ...info, code: 'ZZZE', title: 'NOBODY' })).toBeNull()
    expect(findNames({ ...info, code: '', title: '' })).toBeNull()
  })
})
