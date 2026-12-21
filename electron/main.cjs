// The desktop app: the same radio page in its own window, with the GB Operator
// allowed up front so there is no device picker and no "click to connect".
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, screen, session, shell } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const OPERATOR_VENDOR_ID = 0x16d0
const DEV_SERVER = 'http://localhost:5173'
const DIST = path.join(__dirname, '..', 'dist')
const dev = process.argv.includes('--dev')
const CSP = require('../csp.cjs')
const ICON = path.join(__dirname, '..', 'build', 'icon.png')
// The self-check (and the page scripts it can be given) exists for development
// and CI. An installed app ignores those switches.
const selfTest = app.isPackaged ? undefined : process.env.GBRADIO_SELFTEST // path for a screenshot; the app checks itself and quits

// The self-check runs as its own app: separate settings, and not blocked by (or
// poking at) a GB Radio that is already open.
if (selfTest) app.setPath('userData', path.join(app.getPath('temp'), 'gb-radio-selfcheck'))

// A radio should start playing when a cartridge goes in, without a click first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

/**
 * Serves the built page from this computer only. The sound engine uses
 * threads, which the browser engine allows only on a page served with these
 * two isolation headers, so the files cannot simply be opened from disk.
 */
function serve() {
  const server = http.createServer((request, response) => {
    // Only this app's own window, asking by this address, is answered.
    if (request.headers.host !== `127.0.0.1:${server.address().port}` || request.method !== 'GET') {
      response.writeHead(403).end()
      return
    }
    const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    const file = path.normalize(path.join(DIST, name === '/' ? 'index.html' : name))
    if (!file.startsWith(DIST + path.sep)) {
      response.writeHead(403).end()
      return
    }
    fs.readFile(file, (error, data) => {
      if (error) {
        response.writeHead(404).end()
        return
      }
      response.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': CSP,
        'X-Content-Type-Options': 'nosniff',
      })
      response.end(data)
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`))
  })
}

const isOperator = (device) => Number(device?.vendorId) === OPERATOR_VENDOR_ID

/** Lets the page use the Operator, and nothing else, without asking. */
function allowOperator(origin) {
  const ours = (url) => typeof url === 'string' && url.startsWith(origin)
  const view = session.defaultSession

  view.setPermissionCheckHandler((_contents, permission, requestingOrigin) => {
    if (permission === 'usb' || permission === 'serial') return ours(requestingOrigin)
    return false
  })
  view.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  view.setDevicePermissionHandler(
    // GBRADIO_SELFTEST_NO_DEVICE: for staged screenshots, leave a plugged-in Operator alone.
    (details) => !process.env.GBRADIO_SELFTEST_NO_DEVICE && ours(details.origin) && (details.deviceType === 'usb' || details.deviceType === 'serial') && isOperator(details.device),
  )
  // If the page does ask for a device, answer for the user: the Operator, or nothing.
  view.on('select-usb-device', (event, details, callback) => {
    event.preventDefault()
    callback(details.deviceList.find(isOperator)?.deviceId)
  })
  view.on('select-serial-port', (event, ports, _contents, callback) => {
    event.preventDefault()
    callback(ports.find(isOperator)?.portId ?? '')
  })
}

async function createWindow() {
  const origin = dev ? DEV_SERVER : await serve()
  allowOperator(origin)

  // No frame and a see-through background: the console drawn by the page is
  // the whole window. The page reports the console's size (see preload.cjs)
  // and the window is kept exactly that big.
  const window = new BrowserWindow({
    width: 604,
    height: 700,
    useContentSize: true,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: 'GB Radio',
    icon: ICON,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep reading the cartridge and playing at full speed while minimised.
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  fitWindowToConsole(window)
  addTrayIcon(window)
  setUpUpdates(window)

  // Links (Playback's download page) open in the user's browser; the window only ever shows the radio.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(origin)) event.preventDefault()
  })

  await window.loadURL(origin)
  window.show()
  if (selfTest && process.env.GBRADIO_SELFTEST_MINIMIZED) window.minimize() // self-check: does a cartridge go on air unseen?
  if (selfTest) await runSelfTest(window)
}

let dragsStarted = 0 // counted for the self-check
let closeToTray = true // the page sends the user's setting on start-up
let quitting = false // set once the app is really quitting, so the window may close
let saidStillRunning = false
let trayTooltipForSelfCheck = ''
let tray // kept here so the icon is not garbage-collected away

/**
 * An icon in the notification area, next to the clock. Its tooltip says what
 * is on air and its menu has the playback controls, so the radio can be run
 * from there while the window is minimised. (The taskbar button already has
 * "Close window" on right-click, which Windows provides.)
 */
function addTrayIcon(window) {
  const show = () => {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }
  const send = (command) => () => window.webContents.send('radio:command', command)
  const fromThisWindow = (event) => event.sender === window.webContents
  const text = (value, max) => String(value ?? '').slice(0, max)

  let onAir = null // { game, track, paused }
  const refresh = () => {
    // Windows cuts tooltips off at 127 characters.
    trayTooltipForSelfCheck = onAir ? `${onAir.game} | ${onAir.track}` : 'off air'
    tray.setToolTip(onAir ? text(`GB Radio\n${onAir.game}\n${onAir.paused ? 'Paused: ' : ''}${onAir.track}`, 120) : 'GB Radio: off air')
    const playing = onAir && onAir.track !== 'Live'
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: onAir ? text(onAir.game, 60) : 'Off air', enabled: false },
        ...(onAir ? [{ label: text(onAir.track, 60), enabled: false }] : []),
        { type: 'separator' },
        { label: onAir?.paused ? 'Play' : 'Pause', enabled: Boolean(playing), click: send('toggle') },
        { label: 'Next track', enabled: Boolean(playing), click: send('next') },
        { label: 'Previous track', enabled: Boolean(playing), click: send('previous') },
        { type: 'separator' },
        { label: 'Show GB Radio', click: show },
        { label: 'Minimise', click: () => window.minimize() },
        { type: 'separator' },
        { label: 'Quit GB Radio', click: () => app.quit() },
      ]),
    )
  }

  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32 }))
  tray.on('click', () => (window.isMinimized() || !window.isVisible() ? show() : window.minimize()))
  refresh()

  ipcMain.on('radio:now-playing', (event, state) => {
    if (!fromThisWindow(event)) return
    const next = state && typeof state === 'object'
      ? { game: text(state.game, 100), track: text(state.track, 100), paused: Boolean(state.paused) }
      : null
    // A different game going on air while the window is out of sight gets a quiet notification.
    const newGame = next && next.game !== onAir?.game
    onAir = next
    refresh()
    if (newGame && (window.isMinimized() || !window.isVisible()) && Notification.isSupported()) {
      new Notification({ title: 'GB Radio: on air', body: next.game, silent: true, icon: ICON }).show()
    }
  })
}

/** Handles the page's three window requests, from this window only. */
function fitWindowToConsole(window) {
  const fromThisWindow = (event) => event.sender === window.webContents
  ipcMain.on('window:resize', (event, width, height) => {
    if (!fromThisWindow(event) || !Number.isFinite(width) || !Number.isFinite(height)) return
    const area = screen.getDisplayMatching(window.getBounds()).workArea
    const size = [
      Math.round(Math.min(Math.max(width, 300), area.width)),
      Math.round(Math.min(Math.max(height, 200), area.height)),
    ]
    // A window that the user cannot resize also refuses to be resized by the app on Windows.
    window.setResizable(true)
    window.setContentSize(size[0], size[1])
    window.setResizable(false)
  })
  // Dragging: while the page says the console is held, keep the window under
  // the mouse. Its size is set along with its position, because moving alone
  // lets a frameless window creep in size on scaled displays.
  let drag = null
  const stopDrag = () => {
    if (drag) clearInterval(drag.timer)
    drag = null
  }
  ipcMain.on('window:drag-start', (event) => {
    if (!fromThisWindow(event)) return
    stopDrag()
    const cursor = screen.getCursorScreenPoint()
    const bounds = window.getBounds()
    drag = {
      offset: { x: cursor.x - bounds.x, y: cursor.y - bounds.y },
      size: { width: bounds.width, height: bounds.height },
      timer: setInterval(() => {
        if (window.isDestroyed()) return stopDrag()
        const now = screen.getCursorScreenPoint()
        window.setBounds({ x: now.x - drag.offset.x, y: now.y - drag.offset.y, ...drag.size })
      }, 8),
    }
    dragsStarted++
  })
  ipcMain.on('window:drag-end', (event) => fromThisWindow(event) && stopDrag())
  window.on('closed', stopDrag)

  ipcMain.on('window:minimize', (event) => fromThisWindow(event) && window.minimize())
  ipcMain.on('window:close', (event) => fromThisWindow(event) && window.close())
  ipcMain.on('window:close-to-tray', (event, enabled) => {
    if (fromThisWindow(event)) closeToTray = Boolean(enabled)
  })

  // Closing (the console's own button, the taskbar's "Close window", Alt+F4)
  // hides the radio to the tray when that setting is on; it keeps playing, and
  // the tray icon's menu is where it is quit.
  window.on('close', (event) => {
    if (quitting || !closeToTray) return
    event.preventDefault()
    window.hide()
    if (!saidStillRunning && Notification.isSupported()) {
      saidStillRunning = true
      new Notification({
        title: 'GB Radio is still running',
        body: 'It keeps playing from the tray, next to the clock. Right-click its icon there to quit.',
        silent: true,
        icon: ICON,
      }).show()
    }
  })
}

/**
 * Updates. "Check for updates" in Settings asks GitHub for the latest release
 * of this repository; if it is newer, the user can have it downloaded and
 * installed. Nothing is checked or downloaded unless the user asks.
 *
 * The download is verified against the checksum published with the release.
 * The app is not code-signed, so that checksum, fetched over HTTPS from
 * GitHub, is what vouches for an update.
 */
function setUpUpdates(window) {
  const fromThisWindow = (event) => event.sender === window.webContents
  const tell = (status) => !window.isDestroyed() && window.webContents.send('update:status', status)

  ipcMain.handle('app:info', () => ({ version: app.getVersion(), canUpdate: app.isPackaged && process.platform === 'win32' }))

  let quiet = false // the check in progress was started by the app, not by a click
  let updater = null
  const getUpdater = () => {
    if (updater) return updater
    updater = require('electron-updater').autoUpdater
    updater.autoDownload = false // only when the user says so
    updater.autoInstallOnAppQuit = false
    updater.on('checking-for-update', () => tell({ state: 'checking' }))
    updater.on('update-available', (info) => {
      tell({ state: 'available', version: info.version })
      if (quiet && Notification.isSupported()) {
        new Notification({
          title: `GB Radio ${info.version} is available`,
          body: 'Open Settings in GB Radio to install it.',
          silent: true,
          icon: ICON,
        }).show()
      }
    })
    updater.on('update-not-available', () => tell({ state: 'current', version: app.getVersion() }))
    updater.on('download-progress', (progress) => tell({ state: 'downloading', percent: Math.round(progress.percent) }))
    updater.on('update-downloaded', (info) => {
      tell({ state: 'installing', version: info.version })
      quitting = true // let the window close even with close-to-tray on
      updater.quitAndInstall(true, true) // install quietly, then start the new version
    })
    updater.on('error', (error) => tell({ state: 'error', message: describeUpdateError(error) }))
    return updater
  }

  ipcMain.on('update:check', (event, isQuiet) => {
    if (!fromThisWindow(event)) return
    quiet = Boolean(isQuiet)
    if (!app.isPackaged) return tell({ state: 'error', message: 'Updates work in the installed app, not in a development copy.' })
    getUpdater().checkForUpdates().catch(() => {}) // failures arrive through the 'error' event
  })
  ipcMain.on('update:install', (event) => {
    if (!fromThisWindow(event) || !app.isPackaged) return
    tell({ state: 'downloading', percent: 0 })
    getUpdater().downloadUpdate().catch(() => {})
  })
}

function describeUpdateError(error) {
  const text = String(error?.message ?? error)
  if (/latest\.yml|404|Cannot find/i.test(text)) return 'No update information was found for the latest release.'
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::|network/i.test(text)) return 'Could not reach GitHub. Check your connection and try again.'
  return 'The update could not be completed: ' + text.split('\n')[0].slice(0, 160)
}

/** Reports whether the page came up properly, saves a picture of it, and quits. */
async function runSelfTest(window) {
  await new Promise((resolve) => setTimeout(resolve, Number(process.env.GBRADIO_SELFTEST_WAIT_MS) || 4000))
  if (process.env.GBRADIO_SELFTEST_THEME) {
    // Try a particular console shape: GBRADIO_SELFTEST_THEME=game-boy-advance/indigo
    await window.webContents.executeJavaScript(`(() => {
      const select = document.getElementById('theme')
      select.value = ${JSON.stringify(process.env.GBRADIO_SELFTEST_THEME)}
      select.dispatchEvent(new Event('change'))
    })()`)
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }
  if (process.env.GBRADIO_SELFTEST_JS) {
    // Extra page set-up for a screenshot, e.g. showing the track controls without a cartridge.
    await window.webContents.executeJavaScript(process.env.GBRADIO_SELFTEST_JS)
    await new Promise((resolve) => setTimeout(resolve, 800))
  }
  // The sound engine must start under the page's security policy: start it
  // with no game (WebAssembly, its data file, its filesystem) and count
  // anything the policy blocked along the way.
  const engine = await window.webContents.executeJavaScript(`(async () => {
    const blocked = []
    document.addEventListener('securitypolicyviolation', (e) => blocked.push(e.violatedDirective + ' ' + e.blockedURI))
    try {
      const name = await window.gbRadioSelfCheck.startEngine()
      await new Promise((resolve) => setTimeout(resolve, 500))
      return { started: /mGBA/i.test(name), name, blocked }
    } catch (error) {
      return { started: false, error: String(error), blocked }
    }
  })()`)
  const report = await window.webContents.executeJavaScript(`(async () => ({
    isolated: crossOriginIsolated,
    operatorsVisible: (await navigator.usb.getDevices()).length,
    lamp: document.getElementById('lamp').textContent,
    station: document.getElementById('station').textContent,
    status: document.getElementById('status').textContent,
    device: document.getElementById('device').textContent,
    connectButtonHidden: document.getElementById('connect').hidden,
    clock: document.getElementById('clock').textContent,
    track: document.getElementById('track-name').textContent,
    sound: document.querySelector('.radio').dataset.sound,
    pageHidden: document.hidden,
    console: (({ width, height }) => [width, height])(document.querySelector('.radio').getBoundingClientRect()),
    viewport: [innerWidth, innerHeight],
    layout: document.querySelector('.radio').dataset.layout,
  }))()`)
  // Settings shows the version, and Check for updates answers (a development copy says it cannot update).
  report.updates = await window.webContents.executeJavaScript(`(async () => {
    document.getElementById('check-updates').click()
    await new Promise((resolve) => setTimeout(resolve, 800))
    return { version: document.getElementById('app-version').textContent, message: document.getElementById('update-message').textContent }
  })()`)
  report.engineStarts = engine.started
  report.engineError = engine.error
  report.engineName = engine.name
  report.blockedByPolicy = engine.blocked
  const image = await window.webContents.capturePage()
  // Dragging: a press near the top of the console, above the screen, must start a drag.
  const before = dragsStarted
  const point = { x: Math.round(report.viewport[0] / 2), y: 22 + 30 }
  window.webContents.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 })
  await new Promise((resolve) => setTimeout(resolve, 300))
  window.webContents.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 })
  await new Promise((resolve) => setTimeout(resolve, 300))
  report.dragsFromTop = dragsStarted > before
  report.topElement = await window.webContents.executeJavaScript(
    `(() => { const e = document.elementFromPoint(${point.x}, ${point.y}); return e ? e.tagName + '.' + e.className : null })()`,
  )
  // Window behaviour: it can be minimised to the taskbar and brought back, and has a tray icon.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 600))
  window.minimize()
  await settle()
  report.minimises = window.isMinimized()
  window.restore()
  await settle()
  report.restores = !window.isMinimized() && window.isVisible()
  report.closable = window.isClosable()
  report.trayIcon = Boolean(tray) && !tray.isDestroyed()
  report.trayTooltip = trayTooltipForSelfCheck
  fs.writeFileSync(selfTest, image.toPNG())
  // Closing: with close-to-tray on the window hides and the app stays; with it off the window really closes.
  closeToTray = true
  window.close()
  await settle()
  report.closeHidesToTray = !window.isDestroyed() && !window.isVisible()
  if (!window.isDestroyed()) window.show()
  console.log('SELFTEST ' + JSON.stringify(report))
  app.quit()
}

if (!app.requestSingleInstanceLock()) {
  app.quit() // only one program can use the Operator at a time
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window) {
      if (window.isMinimized()) window.restore()
      window.focus()
    }
  })
  // Lets Windows group the window under the app's own name and icon on the taskbar.
  app.setAppUserModelId('io.github.gbradio.app')
  app.whenReady().then(createWindow)
  app.on('before-quit', () => (quitting = true))
  app.on('window-all-closed', () => app.quit())
}
