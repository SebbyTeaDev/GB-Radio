/** The list of things that happen between a cartridge going in and music coming out. */
export type StageId = 'read' | 'tracks' | 'engine' | 'name' | 'art' | 'titles'
export type StageState = 'waiting' | 'working' | 'done' | 'skipped'

const LABELS: Record<StageId, string> = {
  read: 'Reading the cartridge',
  tracks: 'Finding the music',
  engine: 'Starting the sound engine',
  name: 'Looking up the game online',
  art: 'Fetching the box art',
  titles: 'Naming the tracks',
}
const ORDER: StageId[] = ['read', 'tracks', 'engine', 'name', 'art', 'titles']
const LINGER_MS = 3500

export class Stages {
  private items = new Map<StageId, HTMLLIElement>()
  private states = new Map<StageId, StageState>()
  private hideTimer: number | undefined

  constructor(private list: HTMLElement) {}

  /** Shows a fresh list with every stage waiting. */
  begin(): void {
    clearTimeout(this.hideTimer)
    this.items.clear()
    this.states.clear()
    this.list.replaceChildren(
      ...ORDER.map((id) => {
        const item = document.createElement('li')
        this.items.set(id, item)
        this.render(id, 'waiting')
        return item
      }),
    )
    this.list.hidden = false
  }

  /** Updates one stage. `detail` replaces the usual wording, e.g. with what was found. */
  set(id: StageId, state: StageState, detail?: string): void {
    if (!this.items.has(id)) return
    this.render(id, state, detail)
    const settled = [...this.states.values()].every((s) => s === 'done' || s === 'skipped')
    clearTimeout(this.hideTimer)
    if (settled) this.hideTimer = window.setTimeout(() => this.hide(), LINGER_MS)
  }

  hide(): void {
    clearTimeout(this.hideTimer)
    this.list.hidden = true
  }

  get active(): boolean {
    return !this.list.hidden
  }

  private render(id: StageId, state: StageState, detail?: string): void {
    const item = this.items.get(id)!
    this.states.set(id, state)
    item.dataset.state = state
    item.textContent = detail ?? LABELS[id] + (state === 'working' ? '…' : '')
  }
}

/** Lets the page repaint, so a stage is seen before the work behind it starts. */
export const paint = () => new Promise<void>((resolve) => setTimeout(resolve, 30))
