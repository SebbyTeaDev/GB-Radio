/**
 * Works out which game a cartridge is and finds its box art.
 *
 * Two public sources, both on GitHub:
 *  - the No-Intro game lists kept by the libretro project, which name every
 *    known cartridge by the checksum of its contents;
 *  - the libretro-thumbnails collection, which has box art under those names.
 *
 * The whole list for a system is downloaded and searched here, so that step
 * does not tell anyone which game is in the slot. Asking for the picture does.
 */
import type { CartInfo, System } from '../cart/header'

export interface GameIdentity {
  /** Full catalogue name, e.g. "Pokemon - Crystal Version (USA)". */
  name: string
  /** The name without its bracketed tags. */
  title: string
  /** The bracketed tags: region, revision and so on. */
  tags: string
  /** System the game is catalogued under. */
  system: System
}

const SYSTEM_NAMES: Record<System, string> = {
  GB: 'Nintendo - Game Boy',
  GBC: 'Nintendo - Game Boy Color',
  GBA: 'Nintendo - Game Boy Advance',
}

const LISTS = 'https://raw.githubusercontent.com/libretro/libretro-database/master/metadat/no-intro'
const ART = 'https://raw.githubusercontent.com/libretro-thumbnails'

interface GameList {
  byCrc: Map<string, string>
  byCode: Map<string, string>
}

const lists = new Map<System, Promise<GameList>>()

/** Reads a game list: one `rom ( name "…" size … crc … [serial "…"] )` line per cartridge. */
export function parseList(text: string): GameList {
  const byCrc = new Map<string, string>()
  const byCode = new Map<string, string>()
  const rom = /rom \( name "(.+)\.[a-z0-9]+" size \d+ crc ([0-9A-Fa-f]{8})[^\n]*?(?: serial "([^"]+)")? \)/g
  for (const match of text.matchAll(rom)) {
    const [, name, crc, serial] = match
    byCrc.set(crc.toUpperCase(), name)
    if (serial && !byCode.has(serial)) byCode.set(serial, name)
  }
  return { byCrc, byCode }
}

function loadList(system: System): Promise<GameList> {
  let list = lists.get(system)
  if (!list) {
    list = fetch(`${LISTS}/${encodeURIComponent(SYSTEM_NAMES[system])}.dat`)
      .then((response) => {
        if (!response.ok) throw new Error(`Game list unavailable (${response.status})`)
        return response.text()
      })
      .then(parseList)
    lists.set(system, list)
    list.catch(() => lists.delete(system)) // let a later cartridge try again
  }
  return list
}

export function splitName(name: string, system: System): GameIdentity {
  const cut = name.indexOf(' (')
  return {
    name,
    title: cut < 0 ? name : name.slice(0, cut),
    tags: cut < 0 ? '' : name.slice(cut + 1),
    system,
  }
}

/** Names the game from the CRC-32 of its contents, or for GBA its game code. */
export async function identify(crc: number, info: CartInfo): Promise<GameIdentity | null> {
  const key = (crc >>> 0).toString(16).toUpperCase().padStart(8, '0')
  // Games that also run on the original Game Boy can be filed under either system.
  const systems: System[] = info.system === 'GBA' ? ['GBA'] : info.system === 'GBC' ? ['GBC', 'GB'] : ['GB', 'GBC']
  for (const system of systems) {
    const list = await loadList(system)
    const name = list.byCrc.get(key) ?? (system === 'GBA' ? list.byCode.get(info.code) : undefined)
    if (name) return splitName(name, system)
  }
  return null
}

/** The collection replaces characters that are awkward in file names. */
export const artFileName = (name: string) => name.replace(/[&*/:`<>?\\|"]/g, '_') + '.png'

async function fetchImage(folder: string, file: string, depth = 0): Promise<Blob | null> {
  const response = await fetch(`${folder}/${encodeURIComponent(file)}`)
  if (!response.ok) return null
  const blob = await response.blob()
  if (blob.type.startsWith('image/')) return blob
  // Alternate names are stored as a small text file holding the real file's name.
  if (depth > 0 || blob.size > 300) return null
  const target = (await blob.text()).trim()
  return /^[^/\\]+\.png$/.test(target) ? fetchImage(folder, target, depth + 1) : null
}

/** Fetches the game's box art, or failing that its title screen. */
export async function fetchArt(game: GameIdentity): Promise<Blob | null> {
  const repository = `${ART}/${SYSTEM_NAMES[game.system].replace(/ /g, '_')}/master`
  for (const kind of ['Named_Boxarts', 'Named_Titles']) {
    const image = await fetchImage(`${repository}/${kind}`, artFileName(game.name))
    if (image) return image
  }
  return null
}
