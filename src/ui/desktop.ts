/**
 * Desktop-app behaviour. In the app there is no window frame: the console is
 * the window. The page tells the app how big the console is, so the window
 * can be exactly that outline, and provides the minimise and close buttons a
 * frame would have had.
 */
export interface NowPlaying {
  game: string
  track: string
  paused: boolean
}
export type UpdateStatus =
  | { state: 'checking' }
  | { state: 'current'; version: string }
  | { state: 'available'; version: string }
  | { state: 'downloading'; percent: number }
  | { state: 'installing'; version: string }
  | { state: 'error'; message: string }

export type AppCommand = 'toggle' | 'next' | 'previous'

interface AppBridge {
  resize(width: number, height: number): void
  dragStart(): void
  dragEnd(): void
  nowPlaying(state: NowPlaying | null): void
  onCommand(handler: (command: AppCommand) => void): void
  setCloseToTray(enabled: boolean): void
  appInfo(): Promise<{ version: string; canUpdate: boolean }>
  checkForUpdates(quiet: boolean): void
  installUpdate(): void
  onUpdateStatus(handler: (status: UpdateStatus) => void): void
  minimize(): void
  close(): void
}

const bridge = (window as unknown as { gbRadioApp?: AppBridge }).gbRadioApp

export const isDesktopApp = bridge !== undefined

/** Space around the console for its shadow, in pixels. Must match `html.app body` in style.css. */
const MARGIN = 22

let reported = ''

/** Keeps the tray icon's tooltip and menu in step with what is on air. */
export function reportNowPlaying(state: NowPlaying | null): void {
  const key = JSON.stringify(state)
  if (!bridge || key === reported) return
  reported = key
  bridge.nowPlaying(state)
}

/** How long after start-up the app looks for a newer version, so it never slows the first cartridge. */
const START_UP_CHECK_MS = 5000

/**
 * Wires up updates in Settings: shows the version, checks GitHub when asked
 * (and once at start-up, if `onStart` says so), and offers to install a newer
 * release when there is one. Nothing is downloaded until the user chooses.
 */
export function initUpdates(
  elements: { version: HTMLElement; button: HTMLButtonElement; message: HTMLElement; settingsButton: HTMLElement },
  onStart: () => boolean,
): void {
  if (!bridge) return
  const { version, button, message, settingsButton } = elements
  let found = '' // the newer version waiting to be installed, if any
  let quiet = false // the check in progress is the start-up one: stay silent unless there is news
  const idle = () => {
    button.disabled = false
    button.textContent = found ? `Install ${found}` : 'Check for updates'
  }

  void bridge.appInfo().then((info) => {
    version.textContent = `Version ${info.version}`
    if (!info.canUpdate) return
    setTimeout(() => {
      if (!onStart() || found || button.disabled) return
      quiet = true
      bridge.checkForUpdates(true)
    }, START_UP_CHECK_MS)
  })

  button.addEventListener('click', () => {
    button.disabled = true
    quiet = false
    if (found) bridge.installUpdate()
    else bridge.checkForUpdates(false)
  })

  bridge.onUpdateStatus((status) => {
    switch (status.state) {
      case 'checking':
        if (!quiet) message.textContent = 'Checking…'
        break
      case 'current':
        if (!quiet) message.textContent = `You have the latest version (${status.version}).`
        idle()
        break
      case 'available':
        found = status.version
        message.textContent = `Version ${status.version} is available.`
        settingsButton.dataset.update = status.version
        settingsButton.title = `Version ${status.version} is available`
        idle()
        break
      case 'downloading':
        message.textContent = `Downloading… ${status.percent}%`
        break
      case 'installing':
        message.textContent = `Installing ${status.version}. GB Radio will restart.`
        break
      case 'error':
        // A failed start-up check (offline, say) is not worth interrupting anyone for.
        if (!quiet) message.textContent = status.message
        idle()
        break
    }
    if (status.state !== 'checking') quiet = false
  })
}

/** Tells the app what its close button should do. */
export function setCloseToTray(enabled: boolean): void {
  bridge?.setCloseToTray(enabled)
}

/** Runs `handler` when a playback command comes from the tray menu. */
export function onAppCommand(handler: (command: AppCommand) => void): void {
  bridge?.onCommand(handler)
}

export function initDesktop(console_: HTMLElement): void {
  if (!bridge) return
  document.documentElement.classList.add('app')
  document.getElementById('window-minimize')!.addEventListener('click', () => bridge.minimize())
  document.getElementById('window-close')!.addEventListener('click', () => bridge.close())

  // Dragging. The window follows the mouse from a press anywhere on the
  // console's body until release. (The browser engine's own "drag region"
  // feature left parts of some console shapes ungrabbable.)
  const INTERACTIVE = 'button, input, select, textarea, a, label, #tracks'
  console_.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.target as Element).closest(INTERACTIVE)) return
    console_.setPointerCapture(event.pointerId) // so the release is seen even outside the window
    bridge.dragStart()
  })
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    console_.addEventListener(end, () => bridge.dragEnd())
  }
  window.addEventListener('blur', () => bridge.dragEnd())

  const fit = () => {
    const box = console_.getBoundingClientRect()
    bridge.resize(Math.ceil(box.width) + MARGIN * 2, Math.ceil(box.height) + MARGIN * 2)
  }
  new ResizeObserver(fit).observe(console_)
  fit()
}
