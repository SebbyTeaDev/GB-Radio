// Launches the desktop app, lets it check itself, and fails if anything is off.
//   npm run build && npm run selfcheck
// The app runs as a separate copy (its own settings, no Operator needed) and
// reports: the page loaded with the isolation the sound engine needs, the
// console can be dragged by its top, the window minimises and restores, the
// tray icon exists, and closing hides to the tray. Used by CI.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electron from 'electron'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

const screenshot = join(mkdtempSync(join(tmpdir(), 'gb-radio-selfcheck-')), 'window.png')
const child = spawn(electron, ['.'], { env: { ...process.env, GBRADIO_SELFTEST: screenshot }, stdio: ['ignore', 'pipe', 'inherit'] })

let output = ''
child.stdout.on('data', (chunk) => (output += chunk))
const timer = setTimeout(() => {
  console.error('The app did not finish its self-check within 90 seconds.')
  child.kill()
  process.exit(1)
}, 90_000)

child.on('exit', () => {
  clearTimeout(timer)
  const line = output.split('\n').find((l) => l.startsWith('SELFTEST '))
  if (!line) {
    console.error('The app exited without reporting. Output was:\n' + output)
    process.exit(1)
  }
  const report = JSON.parse(line.slice('SELFTEST '.length))
  const checks = {
    'page is cross-origin isolated (the sound engine needs it)': report.isolated === true,
    'the sound engine starts under the security policy': report.engineStarts === true,
    'the security policy blocked nothing the app needs': Array.isArray(report.blockedByPolicy) && report.blockedByPolicy.length === 0,
    'Settings shows the app version': report.updates?.version === `Version ${version}`,
    'Check for updates answers': typeof report.updates?.message === 'string' && report.updates.message.length > 0,
    'the console is laid out': report.layout === 'tall' || report.layout === 'wide',
    'the window matches the console outline': report.viewport[0] === Math.ceil(report.console[0]) + 44,
    'a press at the top of the console starts a drag': report.dragsFromTop === true,
    'the window minimises': report.minimises === true,
    'the window restores': report.restores === true,
    'the tray icon exists': report.trayIcon === true,
    'closing hides to the tray': report.closeHidesToTray === true,
  }
  let failed = 0
  for (const [name, ok] of Object.entries(checks)) {
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}`)
    if (!ok) failed++
  }
  console.log(`Screenshot: ${screenshot}`)
  if (failed) {
    console.error(`\n${failed} check(s) failed. Full report:\n${JSON.stringify(report, null, 2)}`)
    process.exit(1)
  }
})
