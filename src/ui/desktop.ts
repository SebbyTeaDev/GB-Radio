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
  checkForUpdates(): void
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

/**
 * Wires up "Check for updates" in Settings: shows the version, checks GitHub
 * when asked, and offers to install a newer release when there is one.
 */
export function initUpdates(version: HTMLElement, button: HTMLButtonElement, message: HTMLElement): void {
  if (!bridge) return
  let found = '' // the newer version waiting to be installed, if any
  const idle = () => {
    button.disabled = false
    button.textContent = found ? `Install ${found}` : 'Check for updates'
  }
  void bridge.appInfo().then((info) => {
    version.textContent = `Version ${info.version}`
  })
  button.addEventListener('click', () => {
    button.disabled = true
    if (found) bridge.installUpdate()
    else bridge.checkForUpdates()
  })
  bridge.onUpdateStatus((status) => {
    switch (status.state) {
      case 'checking':
        message.textContent = 'Checking…'
        break
      case 'current':
        message.textContent = `You have the latest version (${status.version}).`
        idle()
        break
      case 'available':
        found = status.version
        message.textContent = `Version ${status.version} is available.`
        idle()
        break
      case 'downloading':
        message.textContent = `Downloading… ${status.percent}%`
        break
      case 'installing':
        message.textContent = `Installing ${status.version}. GB Radio will restart.`
        break
      case 'error':
        message.textContent = status.message
        idle()
        break
    }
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
