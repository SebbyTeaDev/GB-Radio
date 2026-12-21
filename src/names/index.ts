/**
 * Track names, from the files in names/ at the top of the project.
 *
 * A cartridge does not store its songs' titles, so they are kept here: one
 * small JSON file per game, mapping the game's song numbers to names. Anyone
 * can add or correct them (see names/README.md).
 */
import type { CartInfo } from '../cart/header'

export interface NameFile {
  /** The game, for people reading the file. */
  game: string
  /** First three letters of the game code in the cartridge header; the same in every region. */
  codes?: string[]
  /** Header titles, for early Game Boy games that have no game code. */
  titles?: string[]
  /** Where the names came from. */
  source?: string
  /** Song number (as the game counts them) to name. */
  tracks: Record<string, string>
}

const files = import.meta.glob<NameFile>('../../names/*/*.json', { eager: true, import: 'default' })

/** The names for a cartridge's songs, by song number, or null when no file covers the game. */
export function findNames(info: CartInfo): Map<number, string> | null {
  const code = info.code.length === 4 ? info.code.slice(0, 3) : ''
  for (const file of Object.values(files)) {
    if ((code && file.codes?.includes(code)) || (info.title && file.titles?.includes(info.title))) {
      return new Map(Object.entries(file.tracks).map(([song, name]) => [Number(song), name]))
    }
  }
  return null
}

/** Every name file, by path; for the test that checks them. */
export const allNameFiles = files
