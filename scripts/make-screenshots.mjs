// Takes the README's screenshots of the desktop app.
//   npm run build && node scripts/make-screenshots.mjs
// Each picture is the real app window, staged: the page is put into a
// playing state by hand, with no cartridge, no game data and no box art
// involved (the screen shows the track number, as it does for a game without
// art). Track names come from names/. Writes docs/images/*.png.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import electron from 'electron'

const names = (file) => Object.values(JSON.parse(readFileSync(`names/${file}`, 'utf8')).tracks)

/** Page script that makes the window look like a cartridge is on air. */
function stage({ system, title, tags = '', tracks, total = tracks.length, firstSong = 1, current, clock, progress, list = true, stages }) {
  const state = { system, title, tags, tracks, total, firstSong, current, clock, progress, list, stages }
  return `(() => {
    const s = ${JSON.stringify(state)}
    const $ = (id) => document.getElementById(id)
    document.body.dataset.mode = 'tracks'
    $('lamp').dataset.state = 'on'; $('lamp').textContent = 'On air'
    $('system').textContent = s.system; $('station').textContent = s.title; $('tags').textContent = s.tags
    $('status').textContent = 'Now playing'
    $('setup').hidden = true; $('connect').hidden = true
    $('device').textContent = 'GB Operator · firmware 10.1.2'
    const name = s.tracks[s.current] ?? null
    $('track-name').textContent = name ? name + ' · ' + (s.current + 1) + ' of ' + s.total : 'Track ' + (s.current + 1) + ' of ' + s.total
    $('clock').textContent = s.clock; $('track-progress').value = s.progress
    $('dial-number').textContent = String(s.current + 1).padStart(2, '0'); $('dial-total').textContent = 'of ' + s.total
    const list = $('tracks')
    if (!s.list) list.style.display = 'none'
    list.replaceChildren(...Array.from({ length: Math.min(s.total, 40) }, (_, i) => {
      const item = document.createElement('li'), button = document.createElement('button')
      const label = document.createElement('span'), number = document.createElement('span')
      label.className = 'name'; label.textContent = s.tracks[i] ?? 'Track ' + String(i + 1).padStart(2, '0')
      number.className = 'song-number'; number.textContent = '#' + (s.firstSong + i)
      if (i === s.current) button.setAttribute('aria-current', 'true')
      button.append(label, number); item.append(button); return item
    }))
    const row = list.children[s.current]
    if (row) list.scrollTop = Math.max(0, row.offsetTop - 80)
    if (s.stages) {
      const ul = $('stages'); ul.hidden = false
      ul.replaceChildren(...s.stages.map(([state, text]) => { const li = document.createElement('li'); li.dataset.state = state; li.textContent = text; return li }))
      $('lamp').dataset.state = 'busy'; $('lamp').textContent = 'Tuning'; $('status').textContent = ''
    }
  })()`
}

const crystal = names('gb/pokemon-crystal.json')
// FireRed's song table starts its music at song 256, and 64 of its songs are long enough to be tracks.
const firered = names('gba/pokemon-firered-leafgreen.json').slice(0, 64)
const gold = names('gb/pokemon-gold-silver.json')

const SCENES = [
  { file: 'advance', theme: 'game-boy-advance/indigo', scene: { system: 'Game Boy Advance · BPRE', title: 'Pokemon - FireRed Version', tags: '(USA, Europe)', tracks: firered, firstSong: 256, current: 38, clock: '0:42 / 1:12', progress: 0.58 } },
  { file: 'color', theme: 'game-boy-color/atomic-purple', scene: { system: 'Game Boy Color · BYTE', title: 'Pokemon - Crystal Version', tags: '(USA)', tracks: crystal, current: 1, clock: '1:05 / 2:30', progress: 0.43, list: false } },
  { file: 'game-boy', theme: 'game-boy/original-grey', scene: { system: 'Game Boy Color · AAUE', title: 'Pokemon - Gold Version', tags: '(USA, Europe)', tracks: gold, current: 8, clock: '0:20 / 2:30', progress: 0.13, list: false } },
  { file: 'advance-sp', theme: 'game-boy-advance-sp/cobalt', scene: { system: 'Game Boy Advance · AA2E', title: 'Super Mario Advance 2 - Super Mario World', tags: '(USA, Australia)', tracks: [], total: 45, current: 11, clock: '1:48 / 2:30', progress: 0.72, list: false } },
  { file: 'micro', theme: 'game-boy-micro/silver', scene: { system: 'Game Boy Advance · B8CE', title: 'Kingdom Hearts - Chain of Memories', tags: '(USA)', tracks: [], total: 43, current: 5, clock: '0:18 / 2:54', progress: 0.1, list: false } },
  { file: 'loading', theme: 'game-boy-pocket/grey', scene: { system: 'Game Boy Color · BYTE', title: 'Pokemon - Crystal Version', tags: '(USA)', tracks: crystal, current: 0, clock: '0:00', progress: 0, list: false, stages: [
    ['done', 'Read the cartridge (2,048 KB)'], ['done', 'Found 102 tracks (Gold / Silver / Crystal engine)'], ['done', 'Sound engine running'],
    ['done', 'Identified: Pokemon - Crystal Version'], ['working', 'Fetching the box art…'], ['done', 'Named 102 of 102 tracks'],
  ] } },
]

for (const { file, theme, scene } of SCENES) {
  const out = `docs/images/${file}.png`
  await new Promise((resolve, reject) => {
    const child = spawn(electron, ['.'], {
      stdio: 'ignore',
      env: { ...process.env, GBRADIO_SELFTEST: out, GBRADIO_SELFTEST_NO_DEVICE: '1', GBRADIO_SELFTEST_WAIT_MS: '1500', GBRADIO_SELFTEST_THEME: theme, GBRADIO_SELFTEST_JS: stage(scene) },
    })
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${file}: app exited with ${code}`))))
  })
  console.log('Wrote', out)
}
