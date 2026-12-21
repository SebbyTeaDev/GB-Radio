import type { System } from '../cart/header'

/**
 * Console themes: the standard retail shell colours of each Game Boy model.
 * The hex values are approximations by eye, not official colour references.
 */
export interface Theme {
  id: string
  model: string
  name: string
  /** Body colour. */
  shell: string
  /** Button colour. */
  accent: string
  /** Screen background and its dark "pixel" colour. */
  lcd: string
  lcdInk: string
  /** Surround of the screen. */
  bezel: string
}

type Look = Pick<Theme, 'accent' | 'lcd' | 'lcdInk' | 'bezel'>

const DMG: Look = { accent: '#8b1d4f', lcd: '#aebf4a', lcdInk: '#1d3a12', bezel: '#62646f' }
const POCKET: Look = { accent: '#3b3c42', lcd: '#b9c4a2', lcdInk: '#1f2a1c', bezel: '#2c2d32' }
const LIGHT: Look = { accent: '#3b3c42', lcd: '#86d8c4', lcdInk: '#12332c', bezel: '#2c2d32' }
const COLOR: Look = { accent: '#34353b', lcd: '#d9ddcc', lcdInk: '#20242a', bezel: '#2a2b30' }
const ADVANCE: Look = { accent: '#c9cbd3', lcd: '#dfe2d6', lcdInk: '#20242a', bezel: '#1f2025' }
const SP: Look = { accent: '#b9bcc6', lcd: '#e4e7dc', lcdInk: '#20242a', bezel: '#17181c' }
const MICRO: Look = { accent: '#d5d7de', lcd: '#e8eae0', lcdInk: '#20242a', bezel: '#111216' }

const family = (model: string, look: Look, shells: Record<string, string>, overrides: Record<string, Partial<Look>> = {}) =>
  Object.entries(shells).map(([name, shell]): Theme => ({
    id: `${model}/${name}`.toLowerCase().replace(/[^a-z0-9/]+/g, '-'),
    model,
    name,
    shell,
    ...look,
    ...overrides[name],
  }))

export const THEMES: Theme[] = [
  ...family('Game Boy', DMG, {
    'Original Grey': '#c9c6ba',
    'Deep Black': '#2a2a2e',
    'Gorgeous Green': '#1f9d55',
    'Radiant Red': '#d0212d',
    'Vibrant Yellow': '#f2c81e',
    'Traditional White': '#f1f0ea',
    'Cool Blue': '#2a6fc9',
    'High-Tech Transparent': '#dde5e2',
  }, {
    'Deep Black': { accent: '#6f7180' },
    'Radiant Red': { accent: '#3b3c42' },
  }),
  ...family('Game Boy Pocket', POCKET, {
    Grey: '#c2c2bc',
    Red: '#c8102e',
    Yellow: '#f5d21f',
    Green: '#1d8f5a',
    Blue: '#2456a8',
    Black: '#26262a',
    Silver: '#c9cbd0',
    Gold: '#c9a94f',
    Pink: '#f2a7c3',
    Clear: '#e3e8e6',
    'Ice Blue': '#a9d7e6',
    'Emerald Green': '#0f7a5c',
    'Clear Purple': '#9a7fd6',
  }, { Black: { accent: '#6f7180' } }),
  ...family('Game Boy Light', LIGHT, { Gold: '#c9a94f', Silver: '#c9cbd0' }),
  ...family('Game Boy Color', COLOR, {
    Grape: '#6a4fa3',
    Teal: '#0e8f9c',
    Kiwi: '#9bd31e',
    Dandelion: '#f7c81e',
    Berry: '#d6246e',
    'Atomic Purple': '#8f6bd1',
    Clear: '#e3e8e6',
    'Pikachu Yellow': '#ffd60a',
    'Ice Blue': '#9fd3ea',
    'Midnight Blue': '#1f2f6b',
  }, { 'Midnight Blue': { accent: '#c9cbd3' } }),
  ...family('Game Boy Advance', ADVANCE, {
    Indigo: '#4b3fa0',
    Glacier: '#a8cfe8',
    Arctic: '#f2f2ee',
    Fuchsia: '#e0559f',
    Black: '#25252a',
    Spice: '#f08a24',
    Platinum: '#c8c9cc',
    Gold: '#d4af5a',
    'Milky Blue': '#9ec3ee',
    'Milky Pink': '#f3b3cf',
  }, {
    Arctic: { accent: '#8c8f9c' },
    Platinum: { accent: '#6f7180' },
    Glacier: { accent: '#3f6b8f' },
    'Milky Blue': { accent: '#3f6b8f' },
    'Milky Pink': { accent: '#a04a72' },
  }),
  ...family('Game Boy Advance SP', SP, {
    Cobalt: '#2b4f9e',
    Platinum: '#c9cacd',
    Onyx: '#1e1e22',
    Flame: '#c9281e',
    Graphite: '#55585e',
    'Pearl Blue': '#a7c4e2',
    'Pearl Pink': '#f3b7cf',
    'Pearl Green': '#a9d9b4',
    'Classic NES': '#c9c5b9',
    Famicom: '#e9e4d2',
    Gold: '#d4af5a',
    Lime: '#a6d43a',
    Orange: '#f08a24',
  }, {
    Platinum: { accent: '#55585e' },
    'Pearl Blue': { accent: '#3f6b8f' },
    'Pearl Pink': { accent: '#a04a72' },
    'Pearl Green': { accent: '#2f7a48' },
    'Classic NES': { accent: '#b01c2e' },
    Famicom: { accent: '#a3202b' },
  }),
  ...family('Game Boy Micro', MICRO, {
    Silver: '#c8c9cc',
    Black: '#1e1e22',
    Blue: '#3f6fd1',
    Pink: '#f08db5',
    Purple: '#7a52b8',
    Famicom: '#a3202b',
  }, { Silver: { accent: '#55585e' }, Famicom: { accent: '#d4af5a' } }),
]

const DEFAULT_FOR: Record<System, string> = {
  GB: 'game-boy/original-grey',
  GBC: 'game-boy-color/atomic-purple',
  GBA: 'game-boy-advance/indigo',
}

export const themeById = (id: string) => THEMES.find((theme) => theme.id === id)

/** The console a theme belongs to, as used for the player's shape (data-model in the page). */
export const modelOf = (theme: Theme) => theme.id.split('/')[0]
export const defaultTheme = (system: System | null) => themeById(DEFAULT_FOR[system ?? 'GB'])!

type Rgb = [number, number, number]

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const toHex = (rgb: Rgb) => '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
const mix = (a: Rgb, b: Rgb, amount: number): Rgb => a.map((v, i) => v + (b[i] - v) * amount) as Rgb

/** Perceived lightness, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const DARK: Rgb = [28, 30, 36]
const LIGHT_INK: Rgb = [246, 245, 240]
const inkOn = (hex: string) => (luminance(hex) > 0.36 ? DARK : LIGHT_INK)

/** Sets the page's colours from a theme. Text colours are derived so they stay readable. */
export function applyTheme(theme: Pick<Theme, 'shell' | 'accent' | 'lcd' | 'lcdInk' | 'bezel'>): void {
  const shell = toRgb(theme.shell)
  const ink = inkOn(theme.shell)
  const set = (name: string, value: string) => document.documentElement.style.setProperty(name, value)
  set('--shell', theme.shell)
  set('--shell-edge', toHex(mix(shell, [0, 0, 0], 0.22)))
  set('--panel', toHex(mix(shell, ink === DARK ? [255, 255, 255] : [0, 0, 0], 0.32)))
  set('--ink', toHex(ink))
  set('--muted', toHex(mix(ink, shell, 0.38)))
  set('--accent', theme.accent)
  set('--on-accent', toHex(inkOn(theme.accent)))
  set('--bezel', theme.bezel)
  set('--on-bezel', toHex(inkOn(theme.bezel)))
  set('--lcd', theme.lcd)
  set('--lcd-ink', theme.lcdInk)
  set('--page', toHex(mix(shell, [18, 19, 24], 0.86)))
}

/**
 * Builds a theme from a picture's colours: the most common colour becomes
 * the shell, the most vivid colour that stands apart from it the buttons.
 */
export function themeFromPixels(pixels: Uint8ClampedArray): Pick<Theme, 'shell' | 'accent' | 'lcd' | 'lcdInk' | 'bezel'> | null {
  // Colours are grouped into 512 coarse buckets (three bits per channel).
  interface Bucket { count: number; weight: number; vivid: number; sum: Rgb }
  const buckets = new Map<number, Bucket>()
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]]
    const max = Math.max(r, g, b)
    const saturation = max === 0 ? 0 : (max - Math.min(r, g, b)) / max
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
    let bucket = buckets.get(key)
    if (!bucket) buckets.set(key, (bucket = { count: 0, weight: 0, vivid: 0, sum: [0, 0, 0] }))
    bucket.count++
    // White, black and grey fill most box art (borders, logos, rating badges);
    // colourful pixels count for more so the game's own colours win.
    bucket.weight += max < 40 ? 0.15 : 0.15 + saturation
    bucket.vivid += saturation * (max / 255)
    bucket.sum[0] += r
    bucket.sum[1] += g
    bucket.sum[2] += b
  }
  if (!buckets.size) return null
  const colours = [...buckets.values()]
    .map((bucket) => ({
      rgb: bucket.sum.map((v) => v / bucket.count) as Rgb,
      weight: bucket.weight,
      vivid: bucket.vivid,
    }))
    .sort((a, b) => b.weight - a.weight)

  const shell = colours[0].rgb
  const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const accent = colours.filter((colour) => distance(colour.rgb, shell) > 110).sort((a, b) => b.vivid - a.vivid)[0]?.rgb
  const shellHex = toHex(shell)
  const dark = luminance(shellHex) < 0.36
  return {
    shell: shellHex,
    accent: toHex(accent ?? (dark ? [214, 216, 224] : [52, 53, 59])),
    lcd: '#dfe2d6',
    lcdInk: '#20242a',
    bezel: toHex(mix(shell, [14, 15, 19], 0.78)),
  }
}

/** Reads a picture's pixels at a small size, for `themeFromPixels`. */
export async function themeFromImage(image: Blob) {
  const bitmap = await createImageBitmap(image)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 48
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(bitmap, 0, 0, 48, 48)
  bitmap.close()
  return themeFromPixels(context.getImageData(0, 0, 48, 48).data)
}
