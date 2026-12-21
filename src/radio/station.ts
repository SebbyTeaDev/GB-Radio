import type { Radio } from './player'
import type { Repeat } from '../settings'

export interface Track {
  /** Index in the game's song table. */
  song: number
  /** The song's name, when one is known. */
  name?: string
  /** Seconds for one pass through the song, or 0 when unknown. */
  seconds: number
  loops: boolean
  /** Fixed time on air, for songs whose length is unknown. */
  slot?: number
}

const FADE_SECONDS = 3
const TICK_MS = 200
const SILENCE_SECONDS = 4

/** How long a track stays on air: looping songs go round twice, within reason. */
export function airtime(track: Track): number {
  if (track.slot) return track.slot
  if (!track.loops) return track.seconds + 1.5
  return Math.max(45, track.seconds + 15, Math.min(track.seconds * 2, 180))
}

/** Plays a game's tracks one after another, like a radio station. */
export class Station {
  tracks: Track[] = []
  /** Position in `tracks` of the track on air, or -1. */
  current = -1
  paused = false
  shuffle = true
  /** all: keep going round; one: stay on this track; off: stop after the last track. */
  repeat: Repeat = 'all'
  /** True once the last track has finished with repeat off. */
  ended = false
  /** Seconds the current track has been playing. */
  elapsed = 0
  onChange: () => void = () => {}

  private order: number[] = []
  private at = 0
  private timer: number | undefined
  private last = 0
  private quiet = 0

  constructor(private radio: Radio) {}

  get airtime(): number {
    return this.current < 0 ? 0 : airtime(this.tracks[this.current])
  }

  start(tracks: Track[]): void {
    this.stop()
    this.tracks = tracks
    this.reorder()
    this.play(this.order[0])
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
    this.tracks = []
    this.current = -1
    this.paused = false
    this.ended = false
    this.elapsed = 0
    this.radio.setFade(1)
  }

  /** Puts a track on air now; the station carries on from there. */
  play(position: number): void {
    if (!this.tracks[position]) return
    this.at = this.order.indexOf(position)
    this.current = position
    this.elapsed = 0
    this.quiet = 0
    this.paused = false
    this.ended = false
    this.radio.setFade(1)
    this.radio.playSong(this.tracks[position].song)
    this.last = performance.now()
    this.timer ??= window.setInterval(() => this.tick(), TICK_MS)
    this.onChange()
  }

  next(): void {
    if (!this.tracks.length) return
    if (this.at + 1 >= this.order.length) this.reorder(this.current)
    else this.at++
    this.play(this.order[this.at])
  }

  /** What happens when a track's time is up, as opposed to the listener skipping. */
  private advance(): void {
    if (this.repeat === 'one') {
      this.play(this.current)
    } else if (this.repeat === 'off' && this.at + 1 >= this.order.length) {
      this.ended = true
      this.paused = true
      this.radio.pause()
      this.onChange()
    } else {
      this.next()
    }
  }

  previous(): void {
    if (!this.tracks.length) return
    // Like a CD player: back to the start first, to the track before on a second press.
    if (this.elapsed > 3 || this.at === 0) this.play(this.current)
    else this.play(this.order[this.at - 1])
  }

  toggle(): void {
    if (this.current < 0) return
    if (this.ended) {
      // Play again from the top of the order.
      this.at = 0
      this.play(this.order[0])
      return
    }
    this.paused = !this.paused
    if (this.paused) this.radio.pause()
    else this.radio.resume()
    this.last = performance.now()
    this.onChange()
  }

  setShuffle(shuffle: boolean): void {
    this.shuffle = shuffle
    this.reorder(undefined, this.current)
  }

  /** Builds the play order. `avoidFirst` keeps a reshuffle from repeating the track just played. */
  private reorder(avoidFirst?: number, keep?: number): void {
    const order = this.tracks.map((_, i) => i)
    if (this.shuffle) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      if (order.length > 1 && order[0] === avoidFirst) [order[0], order[1]] = [order[1], order[0]]
    }
    this.order = order
    this.at = keep === undefined ? 0 : Math.max(0, order.indexOf(keep))
  }

  private tick(): void {
    const now = performance.now()
    const delta = (now - this.last) / 1000
    this.last = now
    if (this.paused || this.current < 0) return

    this.elapsed += delta
    // A looping song on repeat-one never needs to stop: it loops by itself.
    const endless = this.repeat === 'one' && this.tracks[this.current].loops
    const left = endless ? Infinity : this.airtime - this.elapsed
    this.radio.setFade(Math.min(1, Math.max(0, left / FADE_SECONDS)))

    // A song that ended early, or never made a sound, should not hold the air.
    const silent = !this.radio.blocked && this.radio.level() < 0.001
    this.quiet = silent ? this.quiet + delta : 0
    if (left <= 0 || (this.elapsed > 2 && this.quiet > SILENCE_SECONDS)) this.advance()
    else this.onChange()
  }
}
