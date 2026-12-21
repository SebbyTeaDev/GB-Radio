// Draws the logo options and a comparison sheet showing each at taskbar sizes.
//   node scripts/make-logo-options.mjs
// Writes build/logo-options/<letter>-<name>.svg and build/logo-options.png.
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const tile = (id, from, to) => `
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
  <rect x="32" y="32" width="960" height="960" rx="212" fill="url(#${id})"/>`

const OPTIONS = [
  {
    name: 'handheld-aerial',
    title: 'A  Handheld with aerial',
    body: `${tile('a', '#5a47c8', '#8b1d4f')}
      <g fill="none" stroke="#fff" stroke-width="30" stroke-linecap="round">
        <path d="M700 250a96 96 0 0 1 0 136" opacity=".9"/><path d="M756 196a172 172 0 0 1 0 244" opacity=".65"/><path d="M812 142a248 248 0 0 1 0 352" opacity=".4"/>
      </g>
      <path d="M592 300 648 150" stroke="#f3f1e8" stroke-width="26" stroke-linecap="round"/><circle cx="652" cy="140" r="30" fill="#f3f1e8"/>
      <path d="M286 286h372a44 44 0 0 1 44 44v430a130 130 0 0 1-130 130H286a44 44 0 0 1-44-44V330a44 44 0 0 1 44-44z" fill="#d6d2c5"/>
      <rect x="292" y="336" width="360" height="262" rx="26" fill="#4b4d5a"/><rect x="330" y="366" width="284" height="202" rx="10" fill="#aebf4a"/>
      <g fill="#1d3a12"><rect x="360" y="486" width="34" height="56" rx="6"/><rect x="412" y="436" width="34" height="106" rx="6"/><rect x="464" y="396" width="34" height="146" rx="6"/><rect x="516" y="452" width="34" height="90" rx="6"/></g>
      <g fill="#3b3c42"><rect x="304" y="700" width="126" height="42" rx="12"/><rect x="346" y="658" width="42" height="126" rx="12"/></g>
      <circle cx="548" cy="742" r="34" fill="#8b1d4f"/><circle cx="628" cy="690" r="34" fill="#8b1d4f"/>`,
  },
  {
    name: 'bold-handheld',
    title: 'B  Bold handheld',
    body: `${tile('b', '#8b1d4f', '#c2336f')}
      <path d="M300 150h424a60 60 0 0 1 60 60v504a160 160 0 0 1-160 160H300a60 60 0 0 1-60-60V210a60 60 0 0 1 60-60z" fill="#e2dfd3"/>
      <rect x="310" y="222" width="404" height="300" rx="34" fill="#3d3f4b"/>
      <g fill="#b9cc52"><rect x="372" y="398" width="60" height="76" rx="12"/><rect x="460" y="322" width="60" height="152" rx="12"/><rect x="548" y="270" width="60" height="204" rx="12"/></g>
      <g fill="#3b3c42"><rect x="306" y="660" width="168" height="56" rx="16"/><rect x="362" y="604" width="56" height="168" rx="16"/></g>
      <circle cx="596" cy="716" r="46" fill="#8b1d4f"/><circle cx="694" cy="646" r="46" fill="#8b1d4f"/>`,
  },
  {
    name: 'cartridge-waves',
    title: 'C  Cartridge',
    body: `${tile('c', '#1f2a5c', '#3f51b5')}
      <path d="M262 190h434a40 40 0 0 1 40 40v40h26v520a44 44 0 0 1-44 44H306a44 44 0 0 1-44-44z" fill="#b9bcc6"/>
      <path d="M262 190h434a40 40 0 0 1 40 40v40h26v60H262z" fill="#9da1ad"/>
      <g fill="#8a8e9b"><rect x="312" y="222" width="30" height="76" rx="8"/><rect x="368" y="222" width="30" height="76" rx="8"/><rect x="424" y="222" width="30" height="76" rx="8"/></g>
      <rect x="318" y="376" width="388" height="372" rx="28" fill="#f4f1e6"/>
      <circle cx="512" cy="600" r="40" fill="#8b1d4f"/>
      <g fill="none" stroke="#8b1d4f" stroke-width="34" stroke-linecap="round">
        <path d="M418 506a133 133 0 0 1 188 0"/><path d="M360 448a215 215 0 0 1 304 0" opacity=".6"/>
      </g>`,
  },
  {
    name: 'dial-pad',
    title: 'D  Speaker dial',
    body: `${tile('d', '#23252e', '#3a3d4c')}
      <circle cx="512" cy="512" r="330" fill="#d6d2c5"/>
      <circle cx="512" cy="512" r="330" fill="none" stroke="#8b1d4f" stroke-width="44" stroke-dasharray="26 34"/>
      <circle cx="512" cy="512" r="238" fill="#3d3f4b"/>
      <g fill="#aebf4a"><rect x="372" y="464" width="280" height="96" rx="26"/><rect x="464" y="372" width="96" height="280" rx="26"/></g>
      <circle cx="512" cy="512" r="30" fill="#3d3f4b"/>`,
  },
  {
    name: 'lcd-meter',
    title: 'E  LCD level meter',
    body: `${tile('e', '#aebf4a', '#8ea534')}
      <g fill="#1d3a12">
        <rect x="190" y="560" width="110" height="110"/><rect x="190" y="690" width="110" height="110"/>
        <rect x="330" y="430" width="110" height="110"/><rect x="330" y="560" width="110" height="110"/><rect x="330" y="690" width="110" height="110"/>
        <rect x="470" y="300" width="110" height="110"/><rect x="470" y="430" width="110" height="110"/><rect x="470" y="560" width="110" height="110"/><rect x="470" y="690" width="110" height="110"/>
        <rect x="610" y="430" width="110" height="110"/><rect x="610" y="560" width="110" height="110"/><rect x="610" y="690" width="110" height="110"/>
        <rect x="750" y="690" width="110" height="110"/>
      </g>
      <g fill="#1d3a12" opacity=".28"><rect x="190" y="430" width="110" height="110"/><rect x="330" y="300" width="110" height="110"/><rect x="470" y="170" width="110" height="110"/><rect x="610" y="300" width="110" height="110"/><rect x="750" y="560" width="110" height="110"/></g>`,
  },
  {
    name: 'controls-wave',
    title: 'F  Controls and waves',
    body: `${tile('f', '#4b3fa0', '#7a52b8')}
      <g fill="#f3f1e8"><rect x="150" y="452" width="300" height="120" rx="34"/><rect x="240" y="362" width="120" height="300" rx="34"/></g>
      <circle cx="300" cy="512" r="34" fill="#4b3fa0"/>
      <g fill="none" stroke="#f3f1e8" stroke-width="44" stroke-linecap="round">
        <path d="M560 420a130 130 0 0 1 0 184"/><path d="M650 340a244 244 0 0 1 0 344" opacity=".7"/><path d="M740 262a356 356 0 0 1 0 500" opacity=".4"/>
      </g>`,
  },
]

mkdirSync('build/logo-options', { recursive: true })
const letter = (i) => String.fromCharCode(97 + i)
OPTIONS.forEach((option, i) => {
  writeFileSync(
    `build/logo-options/${letter(i)}-${option.name}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${option.body}\n</svg>\n`,
  )
})

// The sheet: each option large, then at 48, 32, 24 and 16 pixels on a dark and a light taskbar.
const COLUMN = 300
const SIZES = [48, 32, 24, 16]
const at = (option, x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 1024 1024">${option.body}</svg>`
const strip = (option, x, y, dark) => {
  let cursor = x + 18
  const icons = SIZES.map((size) => {
    const icon = at(option, cursor, y + (64 - size) / 2, size)
    cursor += size + 22
    return icon
  }).join('')
  return `<rect x="${x}" y="${y}" width="${COLUMN - 40}" height="64" rx="10" fill="${dark ? '#1f1f23' : '#e9e9ee'}"/>${icons}`
}
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${COLUMN * 3}" height="920" font-family="Segoe UI, system-ui, sans-serif">
  <rect width="100%" height="100%" fill="#2b2d36"/>
  ${OPTIONS.map((option, i) => {
    const x = (i % 3) * COLUMN + 20
    const y = Math.floor(i / 3) * 450 + 20
    return `<text x="${x}" y="${y + 22}" fill="#f1f0ea" font-size="18" font-weight="600">${option.title}</text>
      ${at(option, x + 30, y + 40, 200)}
      ${strip(option, x, y + 256, true)}
      ${strip(option, x, y + 330, false)}
      <text x="${x}" y="${y + 416}" fill="#a8aab6" font-size="12">48 · 32 · 24 · 16 px, on a dark and a light taskbar</text>`
  }).join('')}
</svg>`
await sharp(Buffer.from(sheet)).png().toFile('build/logo-options.png')
console.log('Wrote build/logo-options.png and', OPTIONS.length, 'SVGs in build/logo-options/')
