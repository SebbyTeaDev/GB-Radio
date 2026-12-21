import type { Track } from '../radio/station'

/** One step of asking a running track player for a song: hold some keys, tap another. */
export interface KeyStep {
  hold: string[]
  tap: string
}

/** Everything the radio needs to play a game's music as separate tracks. */
export interface TrackPlan {
  /** Name of the sound engine that was recognised, for display. */
  engine: string
  tracks: Track[]
  /** The game with a track player installed in place of its start-up code. */
  image: Uint8Array
  /** Offset in `image` of the little-endian number of the song played at start-up. */
  songAt: number
  /** Size of that number in bytes. */
  songBytes: 2 | 4
  /** Keypad steps that make the running track player start another song. */
  request(song: number): KeyStep[]
}
