/**
 * Guards on the promises GB Radio makes: it never writes to a cartridge, and
 * it talks to one outside host only. These read the source, so a change that
 * breaks a promise fails here even if nothing else notices.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(ts|cjs|mjs)$/.test(name) && !name.includes('.test.') ? [path] : []
  })
}

const files = [...sources('src'), ...sources('electron')].map((path) => ({ path, text: readFileSync(path, 'utf8') }))

describe('safety', () => {
  it('never calls an Operator command that writes to the cartridge or drives its hardware', () => {
    const writes = /\b(writeSave|writeRtc|setRumble|cameraStart|cameraCapture|setLed)\b/
    expect(files.filter((file) => writes.test(file.text)).map((file) => file.path)).toEqual([])
  })

  it('never puts fetched or cartridge text into the page as HTML, and never evaluates text as code', () => {
    const risky = /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function)\b/
    const page = files.filter((file) => file.path.startsWith('src'))
    expect(page.filter((file) => risky.test(file.text)).map((file) => file.path)).toEqual([])
  })

  it('only contacts raw.githubusercontent.com', () => {
    const hosts = new Set<string>()
    for (const file of files.filter((f) => f.path.startsWith('src'))) {
      if (!/\bfetch\(/.test(file.text)) continue
      for (const match of file.text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) hosts.add(match[1])
    }
    expect([...hosts].sort()).toEqual(['raw.githubusercontent.com'])
  })

  it('allows the same single host in the Content-Security-Policy', () => {
    const csp = readFileSync('csp.cjs', 'utf8')
    expect(csp).toContain("connect-src 'self' https://raw.githubusercontent.com")
    expect(csp).not.toMatch(/unsafe-eval'(?<!wasm-unsafe-eval')/)
    expect(csp).toContain("object-src 'none'")
  })
})
