export type Repeat = 'all' | 'one' | 'off'

export interface Settings {
  volume: number
  muted: boolean
  shuffle: boolean
  repeat: Repeat
  /** Look the game up online for its name and box art. */
  art: boolean
  /** 'cartridge' (colours from the box art) or the id of a console theme. */
  theme: string
  /** Desktop app: the close button hides the radio to the tray instead of quitting. */
  closeToTray: boolean
  /** Desktop app: look for a newer release each time the app starts. */
  checkUpdatesOnStart: boolean
}

const KEY = 'gb-radio'
const DEFAULTS: Settings = { volume: 0.8, muted: false, shuffle: true, repeat: 'all', art: true, theme: 'cartridge', closeToTray: true, checkUpdatesOnStart: true }

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Private browsing: the settings just do not persist.
  }
}
