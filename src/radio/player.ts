import mGBA, { type mGBAEmulator } from '@thenick775/mgba-wasm'
import type { CartInfo } from '../cart/header'
import type { TrackPlan } from '../tracks/plan'

const TIMER_PACED = 0 // Emscripten's EM_TIMING_SETTIMEOUT

/** Waits for the emulated console to get through a few frames (60 a second). */
const frames = (count: number) => new Promise((resolve) => setTimeout(resolve, count * 17))

export type Button = 'start' | 'select' | 'a' | 'b' | 'up' | 'down' | 'left' | 'right'

/**
 * Plays a game's sound by running it in the mGBA core. Everything lives in
 * the core's in-memory filesystem: nothing is saved to disk or IndexedDB.
 */
export class Radio {
  private core: mGBAEmulator | null = null
  private starting: Promise<mGBAEmulator> | null = null
  private onAir = false
  private volume = 0.8
  private fade = 1
  private paused = false
  private path = ''
  private plan: TrackPlan | null = null
  private wanted = -1
  private sending: Promise<void> | null = null

  constructor(private canvas: HTMLCanvasElement) {}

  private boot(): Promise<mGBAEmulator> {
    this.starting ??= (async () => {
      const core = await mGBA({ canvas: this.canvas })
      await core.FSInit()
      core.setCoreSettings({
        autoSaveStateEnable: false,
        restoreAutoSaveStateOnLoad: false,
        rewindEnable: false,
        showFpsCounter: false,
      })
      core.toggleInput(false) // keep the core from capturing the keyboard
      this.core = core
      return core
    })()
    return this.starting
  }

  /** Starts the emulator core without a game and returns its name; used by the app's self-check. */
  async warmUp(): Promise<string> {
    const core = await this.boot()
    return `${core.version.projectName} ${core.version.projectVersion}`
  }

  /** Starts broadcasting a game as it runs by itself, replacing whatever was on air. */
  async tune(rom: Uint8Array, info: CartInfo): Promise<void> {
    const core = await this.boot()
    this.off()
    this.path = `/tmp/station.${info.extension}`
    core.FS.writeFile(this.path, rom)
    this.start(core)
  }

  /** Loads a game prepared for track play. Nothing plays until `playSong`. */
  async loadTracks(plan: TrackPlan, info: CartInfo): Promise<void> {
    const core = await this.boot()
    this.off()
    this.path = `/tmp/station.${info.extension}`
    this.plan = plan
    core.FS.writeFile(this.path, plan.image)
  }

  /**
   * Plays one song from the loaded game's song table, from its start.
   * The game is started once; later songs are requested from the running
   * track player over the keypad, because the core does not give back the
   * memory of a game it is made to reload.
   */
  playSong(song: number): void {
    const core = this.core
    const plan = this.plan
    if (!core || !plan) return
    if (!this.onAir) {
      const bytes = new Uint8Array(new Uint32Array([song]).buffer, 0, plan.songBytes)
      const file = core.FS.open(this.path, 'r+')
      core.FS.write(file, bytes, 0, bytes.length, plan.songAt)
      core.FS.close(file)
      this.start(core)
      return
    }
    this.resume()
    this.wanted = song
    this.sending ??= this.sendRequests(core).finally(() => (this.sending = null))
  }

  /** Sends the most recently wanted song, again if another was asked for meanwhile. */
  private async sendRequests(core: mGBAEmulator): Promise<void> {
    while (this.wanted >= 0 && this.onAir && this.plan) {
      const steps = this.plan.request(this.wanted)
      this.wanted = -1
      for (const step of steps) {
        for (const key of step.hold) core.buttonPress(key)
        await frames(3)
        core.buttonPress(step.tap)
        await frames(3)
        core.buttonUnpress(step.tap)
        await frames(3)
        for (const key of step.hold) core.buttonUnpress(key)
      }
    }
  }

  private start(core: mGBAEmulator): void {
    if (!core.loadGame(this.path, '/tmp/station.sav')) {
      this.off()
      throw new Error('The emulator core could not start this game.')
    }
    this.onAir = true
    this.paused = false
    // Pace the core with a timer, not with screen repaints: repaints stop when
    // the window is covered or the tab is in the background, and a radio has
    // to keep playing there.
    core.setMainLoopTiming(TIMER_PACED, 1000 / 60)
    core.setVolume(this.volume * this.fade)
    core.resumeAudio()
  }

  pause(): void {
    if (!this.onAir || this.paused) return
    this.paused = true
    this.core?.pauseGame()
  }

  resume(): void {
    if (!this.onAir || !this.paused) return
    this.paused = false
    this.core?.resumeGame()
  }

  /** Loudest sample in the most recent audio buffer, 0 to 1. */
  level(): number {
    const buffer = this.onAir ? this.core?.SDL2?.audio?.currentOutputBuffer : undefined
    if (!buffer) return 0
    let peak = 0
    for (const sample of buffer.getChannelData(0)) peak = Math.max(peak, Math.abs(sample))
    return peak
  }

  /** Scales the output without touching the listener's volume setting; for fades. */
  setFade(fade: number): void {
    this.fade = fade
    this.core?.setVolume(this.volume * fade)
  }

  /** Stops the broadcast and forgets the game. */
  off(): void {
    const core = this.core
    if (!core) return
    if (this.onAir) core.quitGame()
    this.onAir = false
    this.plan = null
    this.wanted = -1
    for (const name of core.FS.readdir('/tmp')) {
      if (name.startsWith('station.')) core.FS.unlink(`/tmp/${name}`)
    }
  }

  setVolume(volume: number): void {
    this.volume = volume
    this.core?.setVolume(volume * this.fade)
  }

  /** Taps a console button, for games that wait at a title screen. */
  tap(button: Button): void {
    const core = this.core
    if (!core || !this.onAir) return
    core.buttonPress(button)
    setTimeout(() => core.buttonUnpress(button), 120)
  }

  /** Browsers hold audio until the page has been clicked once. */
  get blocked(): boolean {
    return this.onAir && this.core?.SDL2?.audioContext?.state === 'suspended'
  }

  async unblock(): Promise<void> {
    await this.core?.SDL2?.audioContext?.resume()
  }
}
