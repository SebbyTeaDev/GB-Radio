import { describe, expect, it } from 'vitest'
import { artFileName, parseList, splitName } from './lookup'

const LIST = `clrmamepro (
	name "Nintendo - Game Boy Advance"
)

game (
	name "Some Game (USA, Europe) (En,Fr,De)"
	serial "ABCE"
	rom ( name "Some Game (USA, Europe) (En,Fr,De).gba" size 8388608 crc 9D4F1E18 md5 B63B sha1 FC61 serial "ABCE" )
)
game (
	name "Other Game (Japan) (Rev 1)"
	rom ( name "Other Game (Japan) (Rev 1).gbc" size 2097152 crc 3358e30a md5 3018 sha1 F2F5 )
)
`

describe('parseList', () => {
  const list = parseList(LIST)

  it('indexes games by checksum, whatever its letter case', () => {
    expect(list.byCrc.get('9D4F1E18')).toBe('Some Game (USA, Europe) (En,Fr,De)')
    expect(list.byCrc.get('3358E30A')).toBe('Other Game (Japan) (Rev 1)')
  })

  it('indexes games that have a serial by it', () => {
    expect(list.byCode.get('ABCE')).toBe('Some Game (USA, Europe) (En,Fr,De)')
    expect(list.byCode.size).toBe(1)
  })
})

describe('splitName', () => {
  it('separates the title from its tags', () => {
    expect(splitName('Some Game (USA, Europe) (Rev 1)', 'GBA')).toMatchObject({
      title: 'Some Game',
      tags: '(USA, Europe) (Rev 1)',
    })
  })
  it('copes with a name that has no tags', () => {
    expect(splitName('Plain', 'GB')).toMatchObject({ title: 'Plain', tags: '' })
  })
})

describe('artFileName', () => {
  it('replaces the characters the art collection replaces', () => {
    expect(artFileName('Tom & Jerry: A/B? (USA)')).toBe('Tom _ Jerry_ A_B_ (USA).png')
  })
})
