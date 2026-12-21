// Fails if the repository contains anything that looks like game data.
//   node scripts/check-repo-clean.mjs
// GB Radio ships no game software. This is the guard that keeps it that way:
// no cartridge images, saves or soundtrack rips, no archives that could hide
// them, and no file large enough to be one. Used by CI.
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'

const FORBIDDEN = /\.(gb|gbc|gba|sgb|sav|srm|bin|rom|gbs|gsf|minigsf|zip|7z|rar|gz|tar)$/i
const MAX_BYTES = 1024 * 1024 // the smallest Game Boy game is 32 KB, but nothing honest here is near 1 MB

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const problems = []
for (const file of files) {
  if (FORBIDDEN.test(file)) problems.push(`${file}: this kind of file must not be committed`)
  else if (statSync(file).size > MAX_BYTES) problems.push(`${file}: larger than 1 MB (${statSync(file).size} bytes)`)
}

if (problems.length) {
  console.error('Not clean:\n  ' + problems.join('\n  '))
  process.exit(1)
}
console.log(`Clean: ${files.length} tracked files, none of them game data, archives or oversized.`)
