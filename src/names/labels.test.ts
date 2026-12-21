import { describe, expect, it } from 'vitest'
import { parseAsm, parseC, tidyLabel } from './labels'

describe('tidyLabel', () => {
  it.each([
    ['MUS_CYCLING', 'Cycling'],
    ['MUS_VS_GYM_LEADER', 'Vs. Gym Leader'],
    ['MUS_ROUTE1', 'Route 1'],
    ['MUSIC_ROUTE_12', 'Route 12'],
    ['MUS_OBTAIN_TMHM', 'Obtain TM/HM'],
    ['MUS_SS_ANNE', 'S.S. Anne'],
    ['MUS_HALL_OF_FAME', 'Hall of Fame'],
    ['MUSIC_POKEMON_CENTER', 'Pokémon Center'],
    ['MUS_MT_MOON', 'Mt. Moon'],
    ['BGM_TITLE_SCREEN', 'Title Screen'],
    ['SONG_THE_VALIANT', 'The Valiant'],
  ])('%s -> %s', (label, name) => expect(tidyLabel(label)).toBe(name))
})

describe('parseC', () => {
  it('reads #define lines in decimal and hex, skipping sound effects and placeholders', () => {
    const names = parseC(`#define GUARD_H
#define MUS_DUMMY                 0   // MUS_DUMMY
#define SE_USE_ITEM               1
#define MUS_HEAL                  256 // MUS_ME_ASA
#define MUS_PEWTER                0x13A
#define MUS_EMPTY_0x02            0x02  // No sound
`)
    expect([...names]).toEqual([[256, 'Heal'], [314, 'Pewter']])
  })

  it('reads enums, counting every entry and honouring explicit values', () => {
    const names = parseC(`typedef enum {
    SFX_NONE,
    // BGM
    BGM_CASTLE, /* first song */
    BGM_TITLE_SCREEN,
    SONG_PROLOGUE = 0x10,
    SONG_NEXT,
} Sound;`)
    expect([...names]).toEqual([[1, 'Castle'], [2, 'Title Screen'], [16, 'Prologue'], [17, 'Next']])
  })
})

describe('parseAsm', () => {
  it('numbers songs from zero and stops at the next list', () => {
    const names = parseAsm(`; song ids
	const_def
	const MUSIC_NONE                         ; 00
	const MUSIC_TITLE                        ; 01
	const MUSIC_ROUTE_1                      ; 02
DEF NUM_MUSIC_SONGS EQU const_value

	const_def 7
	shift_const RADIO_TOWER_MUSIC
	const MUSIC_OTHER_THING
`)
    expect([...names]).toEqual([[1, 'Title'], [2, 'Route 1']])
  })
})
