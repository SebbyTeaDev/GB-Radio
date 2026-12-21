import './style.css'
import { crc32 } from '@epilogue/opsdk'
import { fetchArt, identify, type GameIdentity } from './art/lookup'
import { findNames } from './names'
import { parseHeader, type CartInfo, type System } from './cart/header'
import { OperatorWatcher, type WatcherEvent } from './operator/watcher'
import { Radio, type Button } from './radio/player'
import { Station, type Track } from './radio/station'
import { loadSettings, saveSettings, type Repeat } from './settings'
import { planGen2 } from './tracks/gen2'
import { planMp2k } from './tracks/mp2k'
import { planRecipe } from './tracks/recipes'
import type { TrackPlan } from './tracks/plan'
import { initDesktop, initUpdates, isDesktopApp, onAppCommand, reportNowPlaying, setCloseToTray } from './ui/desktop'
import { paint, Stages } from './ui/stages'
import { applyTheme, defaultTheme, modelOf, themeById, themeFromImage, THEMES, type Theme } from './ui/themes'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const lamp = $('lamp')
const system = $('system')
const stationName = $('station')
const tags = $('tags')
const status = $('status')
const device = $('device')
const progress = $<HTMLProgressElement>('progress')
const connect = $<HTMLButtonElement>('connect')
const setup = $('setup')
const volume = $<HTMLInputElement>('volume')
const mute = $<HTMLButtonElement>('mute')
const taps = [...document.querySelectorAll<HTMLButtonElement>('[data-tap]')]
const shell = document.querySelector<HTMLElement>('.radio')!
const stages = new Stages($('stages'))
const trackList = $<HTMLOListElement>('tracks')
const trackName = $('track-name')
const trackProgress = $<HTMLProgressElement>('track-progress')
const toggle = $<HTMLButtonElement>('toggle')
const clock = $('clock')
const art = $<HTMLImageElement>('art')
const shuffle = $<HTMLButtonElement>('shuffle')
const repeat = $<HTMLButtonElement>('repeat')
const settingsToggle = $<HTMLButtonElement>('settings-toggle')
const settingsPanel = $('settings')
const themeSelect = $<HTMLSelectElement>('theme')
const artSetting = $<HTMLInputElement>('art-setting')

const radio = new Radio($<HTMLCanvasElement>('screen'))
const station = new Station(radio)
const watcher = new OperatorWatcher()
const settings = loadSettings()

const SYSTEM_NAMES = { GB: 'Game Boy', GBC: 'Game Boy Color', GBA: 'Game Boy Advance' }
const CLICK = 'Click anywhere to turn the sound on.'
const PLAY_ICON = 'M7 4v16l13-8z'
const PAUSE_ICON = 'M6 4h4v16H6zM14 4h4v16h-4z'
const SOUND_ICON = 'M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12'
const MUTED_ICON = 'M16 9l5 6M21 9l-5 6'
const REPEAT_LABELS: Record<Repeat, string> = { all: 'Repeat all', one: 'Repeat one', off: 'Repeat off' }

/** What is on air, for the things that outlive a single screen update. */
let cartridge = 0 // goes up with every cartridge, so slow lookups can tell they are stale
let onAirSystem: System | null = null
let gameTitle = ''
let artTheme: Pick<Theme, 'shell' | 'accent' | 'lcd' | 'lcdInk' | 'bezel'> | null = null
let artUrl = ''
let shown = -1 // position of the track the list currently highlights

const trackLabel = (track: Track, position: number) => track.name ?? `Track ${String(position + 1).padStart(2, '0')}`
const time = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const save = () => saveSettings(settings)

// ---------------------------------------------------------------- display

function show(state: 'off' | 'busy' | 'on', title: string, message: string, info?: CartInfo): void {
  lamp.dataset.state = state
  lamp.textContent = state === 'on' ? 'On air' : state === 'busy' ? 'Tuning' : 'Off air'
  stationName.textContent = title
  status.textContent = message
  system.textContent = info ? SYSTEM_NAMES[info.system] + (info.code ? ` · ${info.code}` : '') : ''
  if (state !== 'busy') progress.hidden = true
  for (const tap of taps) tap.disabled = state !== 'on'
}

/**
 * Sets the player's shape and colours. A chosen console theme gives both.
 * Otherwise the shape is the console the cartridge was made for, in that
 * console's standard colour ('console') or the box art's colours ('cartridge').
 */
function refreshTheme(): void {
  const chosen = themeById(settings.theme)
  const base = chosen ?? defaultTheme(onAirSystem)
  const fromArt = !chosen && settings.theme === 'cartridge' && artTheme
  applyTheme(fromArt ? { ...base, shell: artTheme!.shell, accent: artTheme!.accent, bezel: artTheme!.bezel } : base)
  shell.dataset.model = modelOf(base)
  layOut()
}

/** Advance and Micro are held sideways, when the window has room for that. */
function layOut(): void {
  const sideways = shell.dataset.model === 'game-boy-advance' || shell.dataset.model === 'game-boy-micro'
  shell.dataset.layout = sideways && (isDesktopApp || window.innerWidth >= 760) ? 'wide' : 'tall'
}

function setArt(url: string): void {
  if (artUrl) URL.revokeObjectURL(artUrl)
  artUrl = url
  art.hidden = !url
  if (url) art.src = url
  else art.removeAttribute('src')
}

/** Everything off: no game in the emulator, no track list, no art. */
function offAir(): void {
  cartridge++
  station.stop()
  radio.off()
  trackList.replaceChildren()
  delete document.body.dataset.mode
  tags.textContent = ''
  gameTitle = ''
  onAirSystem = null
  artTheme = null
  setArt('')
  refreshTheme()
  reportNowPlaying(null)
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
}

// ---------------------------------------------------------------- cartridge

/** Finds the game's songs, when it uses a sound engine this app understands. */
function findTracks(rom: Uint8Array, info: CartInfo): TrackPlan | null {
  return info.system === 'GBA' ? (planMp2k(rom) ?? planRecipe(rom, info.code)) : planGen2(rom)
}

async function broadcast(rom: Uint8Array): Promise<void> {
  const reading = stages.active // the Operator path has already shown the list while reading
  offAir()
  const info = parseHeader(rom)
  if (!info) {
    stages.hide()
    show('off', 'Unknown cartridge', 'This does not look like a Game Boy or Game Boy Advance game.')
    return
  }
  if (!reading) stages.begin()
  stages.set('read', 'done', `Read the cartridge (${Math.round(rom.length / 1024).toLocaleString()} KB)`)
  onAirSystem = info.system
  gameTitle = info.title || 'Untitled cartridge'
  refreshTheme()
  show('busy', gameTitle, '', info)
  if (settings.art) void lookUp(rom, info, cartridge)
  else {
    for (const stage of ['name', 'art'] as const) stages.set(stage, 'skipped', 'Online lookup is off')
  }
  try {
    stages.set('tracks', 'working')
    await paint()
    const plan = findTracks(rom, info)
    if (plan) {
      stages.set('tracks', 'done', `Found ${plan.tracks.length} tracks (${plan.engine} engine)`)
      nameTracks(info, plan.tracks)
      stages.set('engine', 'working')
      await paint()
      await radio.loadTracks(plan, info)
      renderTracks(plan.tracks)
      document.body.dataset.mode = 'tracks'
      show('on', gameTitle, '', info)
      station.start(plan.tracks)
    } else {
      stages.set('tracks', 'skipped', 'Sound engine not recognised: playing the game live')
      stages.set('titles', 'skipped', 'No track names in live mode')
      stages.set('engine', 'working')
      await paint()
      await radio.tune(rom, info)
      document.body.dataset.mode = 'live'
      reportNowPlaying({ game: gameTitle, track: 'Live', paused: false })
      show('on', gameTitle, "GB Radio does not know this game's sound engine yet, so it is playing the game live.", info)
    }
    stages.set('engine', 'done', 'Sound engine running')
  } catch (error) {
    offAir()
    stages.hide()
    show('off', info.title || 'Untitled cartridge', error instanceof Error ? error.message : String(error), info)
  }
}

/** Names the game and fetches its box art; neither is needed for the music to start. */
async function lookUp(rom: Uint8Array, info: CartInfo, forCartridge: number): Promise<void> {
  const current = () => forCartridge === cartridge
  try {
    stages.set('name', 'working')
    const game: GameIdentity | null = await identify(crc32(rom), info)
    if (!current()) return
    if (!game) {
      stages.set('name', 'skipped', 'Not in the online game lists')
      stages.set('art', 'skipped', 'No box art without a name')
      return
    }
    stages.set('name', 'done', `Identified: ${game.title}`)
    gameTitle = game.title
    stationName.textContent = game.title
    tags.textContent = game.tags
    updateMediaSession()
    stages.set('art', 'working')
    const image = await fetchArt(game)
    if (!current()) return
    if (!image) {
      stages.set('art', 'skipped', 'No box art online for this game')
      return
    }
    setArt(URL.createObjectURL(image))
    art.alt = `Box art of ${game.title}`
    artTheme = await themeFromImage(image)
    if (!current()) return
    stages.set('art', 'done', 'Box art loaded')
    refreshTheme()
    updateMediaSession()
  } catch {
    // Offline or the collection is unreachable: the radio works without a name or a picture.
    if (!current()) return
    stages.set('name', 'skipped', 'Could not reach the online game lists')
    stages.set('art', 'skipped', 'No box art')
  }
}

/** Gives the tracks their names from the project's name files (names/). */
function nameTracks(info: CartInfo, tracks: Track[]): void {
  const names = findNames(info)
  let named = 0
  for (const track of tracks) {
    track.name = names?.get(track.song)
    if (track.name) named++
  }
  if (named) stages.set('titles', 'done', `Named ${named} of ${tracks.length} tracks`)
  else stages.set('titles', 'skipped', 'No track names for this game yet')
}

// ---------------------------------------------------------------- tracks

function renderTracks(tracks: Track[]): void {
  shown = -1
  trackList.replaceChildren(
    ...tracks.map((track, position) => {
      const item = document.createElement('li')
      const button = document.createElement('button')
      const name = document.createElement('span')
      const length = document.createElement('span')
      name.className = 'name'
      name.textContent = trackLabel(track, position)
      length.className = 'length'
      length.textContent = track.seconds ? time(track.seconds) + (track.loops ? ' ↻' : '') : ''
      if (track.seconds) length.title = track.loops ? 'Loops' : 'Plays once'
      const number = document.createElement('span')
      number.className = 'song-number'
      number.textContent = `#${track.song}`
      number.title = 'Song number in the game, for adding track names (see names/README.md)'
      button.append(name, length, number)
      button.addEventListener('click', () => station.play(position))
      item.append(button)
      return item
    }),
  )
}

function updateMediaSession(): void {
  if (!('mediaSession' in navigator) || station.current < 0) return
  navigator.mediaSession.metadata = new MediaMetadata({
    title: station.tracks[station.current].name ?? `Track ${station.current + 1}`,
    artist: gameTitle,
    album: 'GB Radio',
    artwork: artUrl ? [{ src: artUrl }] : [],
  })
  navigator.mediaSession.playbackState = station.paused ? 'paused' : 'playing'
}

station.onChange = () => {
  const position = station.current
  if (position < 0) return
  if (position !== shown) {
    shown = position
    ;[...trackList.children].forEach((item, i) => {
      const button = item.firstElementChild!
      if (i === position) {
        button.setAttribute('aria-current', 'true')
        // Scroll the list only, never the page.
        const row = item as HTMLElement
        const top = row.offsetTop // the list is the offset parent (position: relative)
        if (top < trackList.scrollTop) trackList.scrollTop = top
        else if (top + row.offsetHeight > trackList.scrollTop + trackList.clientHeight) {
          trackList.scrollTop = top + row.offsetHeight - trackList.clientHeight
        }
      } else {
        button.removeAttribute('aria-current')
      }
    })
    $('dial-number').textContent = String(position + 1).padStart(2, '0')
    $('dial-total').textContent = `of ${station.tracks.length}`
    const name = station.tracks[position].name
    trackName.textContent = name ? `${name} · ${position + 1} of ${station.tracks.length}` : `Track ${position + 1} of ${station.tracks.length}`
    updateMediaSession()
  }
  shell.dataset.sound = radio.level() > 0.001 ? 'on' : 'off'
  reportNowPlaying({
    game: gameTitle,
    track: station.tracks[position].name ?? `Track ${position + 1} of ${station.tracks.length}`,
    paused: station.paused,
  })
  $('toggle-icon').setAttribute('d', station.paused ? PLAY_ICON : PAUSE_ICON)
  toggle.setAttribute('aria-label', station.paused ? 'Play' : 'Pause')
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = station.paused ? 'paused' : 'playing'

  // A looping track on repeat-one has no end to count towards.
  const endless = station.repeat === 'one' && station.tracks[position].loops
  clock.textContent = endless ? time(station.elapsed) : `${time(station.elapsed)} / ${time(station.airtime)}`
  trackProgress.value = endless ? 1 : Math.min(1, station.elapsed / station.airtime)
  status.textContent = radio.blocked
    ? CLICK
    : station.ended
      ? 'That was the last track. Press play to start again.'
      : station.paused
        ? 'Paused'
        : 'Now playing'
}

// ---------------------------------------------------------------- controls

function setShuffle(on: boolean): void {
  settings.shuffle = on
  station.setShuffle(on)
  shuffle.setAttribute('aria-pressed', String(on))
  save()
}

function setRepeat(mode: Repeat): void {
  settings.repeat = mode
  station.repeat = mode
  repeat.setAttribute('aria-pressed', String(mode !== 'off'))
  $('repeat-label').textContent = REPEAT_LABELS[mode]
  save()
  station.onChange()
}

function setVolume(value: number, muted: boolean): void {
  settings.volume = value
  settings.muted = muted
  radio.setVolume(muted ? 0 : value)
  volume.value = String(value)
  mute.setAttribute('aria-pressed', String(muted))
  mute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute')
  $('mute-icon').setAttribute('d', muted ? MUTED_ICON : SOUND_ICON)
  save()
}

const nextRepeat: Record<Repeat, Repeat> = { all: 'one', one: 'off', off: 'all' }

shuffle.addEventListener('click', () => setShuffle(!settings.shuffle))
repeat.addEventListener('click', () => setRepeat(nextRepeat[settings.repeat]))
$('previous').addEventListener('click', () => station.previous())
$('next').addEventListener('click', () => station.next())
toggle.addEventListener('click', () => station.toggle())
mute.addEventListener('click', () => setVolume(settings.volume, !settings.muted))
const nudgeVolume = (by: number) => setVolume(Math.min(1, Math.max(0, Math.round((settings.volume + by) * 100) / 100)), false)
$('volume-up').addEventListener('click', () => nudgeVolume(0.1))
$('volume-down').addEventListener('click', () => nudgeVolume(-0.1))
volume.addEventListener('input', () => setVolume(Number(volume.value), false))
connect.addEventListener('click', () => void watcher.connect(true))
for (const tap of taps) tap.addEventListener('click', () => radio.tap(tap.dataset.tap as Button))

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  // Let a focused control have its own key.
  if (event.target instanceof Element && event.target.closest('input, select, textarea, button, a')) return
  const inTracks = station.current >= 0
  const actions: Record<string, () => void> = {
    ' ': () => inTracks && station.toggle(),
    ArrowRight: () => inTracks && station.next(),
    ArrowLeft: () => inTracks && station.previous(),
    s: () => setShuffle(!settings.shuffle),
    r: () => setRepeat(nextRepeat[settings.repeat]),
    m: () => setVolume(settings.volume, !settings.muted),
  }
  const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key]
  if (!action) return
  event.preventDefault()
  action()
})

if ('mediaSession' in navigator) {
  const media = navigator.mediaSession
  media.setActionHandler('play', () => station.paused && station.toggle())
  media.setActionHandler('pause', () => !station.paused && station.toggle())
  media.setActionHandler('nexttrack', () => station.next())
  media.setActionHandler('previoustrack', () => station.previous())
}

// ---------------------------------------------------------------- settings

themeSelect.append(new Option("Match the cartridge: its console's shape, its box art's colours", 'cartridge'))
themeSelect.append(new Option("Match the cartridge: its console's shape and standard colour", 'console'))
for (const model of new Set(THEMES.map((theme) => theme.model))) {
  const group = document.createElement('optgroup')
  group.label = model
  for (const theme of THEMES.filter((t) => t.model === model)) group.append(new Option(theme.name, theme.id))
  themeSelect.append(group)
}
themeSelect.value = themeById(settings.theme) || settings.theme === 'console' ? settings.theme : 'cartridge'
themeSelect.addEventListener('change', () => {
  settings.theme = themeSelect.value
  save()
  refreshTheme()
})

artSetting.checked = settings.art
artSetting.addEventListener('change', () => {
  settings.art = artSetting.checked
  save()
  // Takes effect with the next cartridge; what is on screen stays until then.
})

const closeToTray = $<HTMLInputElement>('close-to-tray')
closeToTray.checked = settings.closeToTray
setCloseToTray(settings.closeToTray)
closeToTray.addEventListener('change', () => {
  settings.closeToTray = closeToTray.checked
  save()
  setCloseToTray(settings.closeToTray)
})

const updatesOnStart = $<HTMLInputElement>('updates-on-start')
updatesOnStart.checked = settings.checkUpdatesOnStart
updatesOnStart.addEventListener('change', () => {
  settings.checkUpdatesOnStart = updatesOnStart.checked
  save()
})
initUpdates(
  { version: $('app-version'), button: $<HTMLButtonElement>('check-updates'), message: $('update-message'), settingsButton: settingsToggle },
  () => settings.checkUpdatesOnStart,
)

settingsToggle.addEventListener('click', () => {
  settingsPanel.hidden = !settingsPanel.hidden
  settingsToggle.setAttribute('aria-expanded', String(!settingsPanel.hidden))
})

// ---------------------------------------------------------------- Operator

function onWatcher(event: WatcherEvent): void {
  switch (event.type) {
    case 'connected':
      device.textContent = `GB Operator ${event.serial} · firmware ${event.firmware}`
      connect.hidden = true
      setup.hidden = true
      break
    case 'disconnected':
      offAir()
      stages.hide()
      device.textContent = 'No Operator connected.'
      connect.hidden = false
      setup.hidden = false
      show('off', 'No cartridge', `Operator disconnected (${event.reason}). Plug it back in to resume.`)
      break
    case 'empty':
      offAir()
      stages.hide()
      show('off', 'No cartridge', 'Insert a cartridge to tune in.')
      break
    case 'unreadable':
      offAir()
      stages.hide()
      show('off', 'Unreadable cartridge', 'The cartridge did not read. Clean the contacts and reseat it.')
      break
    case 'reading': {
      if (progress.hidden) {
        offAir()
        stages.begin()
      }
      const percent = Math.round((event.done / event.total) * 100)
      show('busy', 'New cartridge', '')
      stages.set('read', 'working', `Reading the cartridge… ${percent}%`)
      progress.hidden = false
      progress.value = event.done / event.total
      break
    }
    case 'rom':
      void broadcast(event.rom)
      break
    case 'error':
      stages.hide()
      show('off', stationName.textContent || 'No cartridge', event.message)
      break
  }
}

watcher.on(onWatcher)
// For the app's self-check: start the sound engine with no game, to prove it runs under the security policy.
Object.assign(window, { gbRadioSelfCheck: { startEngine: () => radio.warmUp() } })
if (import.meta.env.DEV) Object.assign(window, { radio, station, watcher, broadcast }) // for poking at from the console

// Audio needs one click on the page; after that, cartridge swaps play on their own.
document.addEventListener('pointerdown', () => {
  if (radio.blocked) void radio.unblock()
})

window.addEventListener('resize', layOut)
onAppCommand((command) => {
  if (station.current < 0) return
  if (command === 'toggle') station.toggle()
  else if (command === 'next') station.next()
  else station.previous()
})
initDesktop(shell)
setShuffle(settings.shuffle)
setRepeat(settings.repeat)
setVolume(settings.volume, settings.muted)
refreshTheme()

if (!OperatorWatcher.supported) {
  connect.disabled = true
  status.textContent = 'This browser cannot talk to USB devices. Use Chrome or Edge on a desktop.'
} else if (!crossOriginIsolated) {
  status.textContent = 'This page is not cross-origin isolated, so the sound engine cannot start.'
} else {
  // Reopen an Operator that was allowed on an earlier visit (in the desktop
  // app, always), and keep trying while it is unplugged or held by another program.
  void watcher.connect(false)
  setInterval(() => {
    if (!watcher.connected) void watcher.connect(false)
  }, 3000)
}
