// The only bridge between the page and the app: a few window actions.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('gbRadioApp', {
  /** Asks for the window to be exactly this big: the console's outline plus a margin for its shadow. */
  resize: (width, height) => ipcRenderer.send('window:resize', width, height),
  /** The user has grabbed the console: move the window with the mouse until dragEnd. */
  dragStart: () => ipcRenderer.send('window:drag-start'),
  dragEnd: () => ipcRenderer.send('window:drag-end'),
  /** Tells the app what is on air, for the tray icon: { game, track, paused } or null when off air. */
  nowPlaying: (state) => ipcRenderer.send('radio:now-playing', state),
  /** Calls `handler` with 'toggle', 'next' or 'previous' when the tray menu is used. */
  onCommand: (handler) => ipcRenderer.on('radio:command', (_event, command) => handler(command)),
  /** Whether the close button hides the radio to the tray (true) or quits (false). */
  setCloseToTray: (enabled) => ipcRenderer.send('window:close-to-tray', Boolean(enabled)),
  /** The app's version, and whether this is an installed copy that can update itself. */
  appInfo: () => ipcRenderer.invoke('app:info'),
  /**
   * Looks on GitHub for a newer release. Progress and results arrive through
   * onUpdateStatus. `quiet` is for the check at start-up: a newer version is
   * announced with a notification, and anything else is kept to itself.
   */
  checkForUpdates: (quiet) => ipcRenderer.send('update:check', Boolean(quiet)),
  /** Downloads the update that was found, then restarts into it. */
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdateStatus: (handler) => ipcRenderer.on('update:status', (_event, status) => handler(status)),
  minimize: () => ipcRenderer.send('window:minimize'),
  close: () => ipcRenderer.send('window:close'),
})
