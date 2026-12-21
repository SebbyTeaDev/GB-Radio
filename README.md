<div align="center">

<img src="build/icon.png" width="112" alt="GB Radio icon">

# GB Radio

**Put a cartridge in. Its soundtrack goes on air.**

GB Radio turns the cartridge in an [Epilogue GB Operator](https://www.epilogue.co/product/gb-operator)
into a radio station of its own music, track by track.

[![CI](https://github.com/SebbyTeaDev/GB-Radio/actions/workflows/ci.yml/badge.svg)](https://github.com/SebbyTeaDev/GB-Radio/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/SebbyTeaDev/GB-Radio)](https://github.com/SebbyTeaDev/GB-Radio/releases/latest)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

[**Download for Windows**](https://github.com/SebbyTeaDev/GB-Radio/releases/latest) ·
[What plays](#what-plays-as-tracks) ·
[Add track names](names/README.md) ·
[Build it yourself](#build-it-yourself)

<br>

<img src="docs/images/advance.png" width="760" alt="GB Radio shaped like a Game Boy Advance, playing Victory Road from Pokemon FireRed, with a d-pad on the left, A and B buttons on the right, and the track list below">

</div>

<br>

## What it does

<table>
<tr>
<td width="33%" valign="top">

### Plug in and listen

Insert a Game Boy, Game Boy Color or Game Boy Advance cartridge. GB Radio reads it, finds the music and starts
playing. Swap the cartridge and the station retunes.

</td>
<td width="33%" valign="top">

### Real tracks, not a recording

The music is played by the game's own sound engine, one song at a time, with shuffle, repeat, previous and
next. Sound effects are left out.

</td>
<td width="33%" valign="top">

### Stays out of the way

Minimise it or close it to the tray and it keeps playing. A new cartridge goes on air by itself, and the tray
icon has the playback controls.

</td>
</tr>
<tr>
<td valign="top">

### Your cartridge is safe

GB Radio only ever reads. It cannot write to a cartridge, so saves are never touched.

</td>
<td valign="top">

### Nothing is kept

The game is held in memory while it is on air and is never written to disk. The project contains no game
software.

</td>
<td valign="top">

### Free and open

MIT-licensed, built on Epilogue's official [Operator SDK](https://www.epilogue.co/developers) and the
[mGBA](https://mgba.io) emulator core.

</td>
</tr>
</table>

## The console is the window

There is no window frame. The player takes the shape of the console the cartridge was made for, and its colours
from the game's box art. Or pick any of 62 console colours yourself, from the original grey Game Boy to the
Micro.

<table>
<tr>
<td align="center" width="50%"><img src="docs/images/game-boy.png" width="330" alt="GB Radio shaped like the original grey Game Boy"><br><sub><b>Game Boy</b></sub></td>
<td align="center" width="50%"><img src="docs/images/color.png" width="330" alt="GB Radio shaped like an Atomic Purple Game Boy Color"><br><sub><b>Game Boy Color</b></sub></td>
</tr>
<tr>
<td align="center"><img src="docs/images/advance-sp.png" width="330" alt="GB Radio shaped like a cobalt Game Boy Advance SP"><br><sub><b>Game Boy Advance SP</b></sub></td>
<td align="center"><img src="docs/images/micro.png" width="420" alt="GB Radio shaped like a silver Game Boy Micro"><br><sub><b>Game Boy Micro</b></sub></td>
</tr>
</table>

<sub>These screenshots are the real app window, staged without a cartridge, so the screen shows the track number.
With a cartridge in and online lookup on, it shows the game's box art.</sub>

## Get it

1. Download **GB-Radio-Setup** from the [latest release](https://github.com/SebbyTeaDev/GB-Radio/releases/latest)
   and run it.
2. Windows will say *"Windows protected your PC"* because the app is not code-signed yet. Choose **More info**,
   then **Run anyway**.
3. Plug in your GB Operator, put a cartridge in, and open GB Radio.

**You need**

- An Epilogue GB Operator on firmware **10.1.0 or newer**. Epilogue's
  [Playback](https://www.epilogue.co/software/playback) app installs the update; no other driver is needed.
- Playback **closed** while GB Radio runs. Only one program can use the Operator at a time.
- Cartridges you own.

Windows only for now. A Mac build is set up but untested. On any system you can also
[run it in a browser](#build-it-yourself).

## What plays as tracks

| Cartridge | What you get |
| --- | --- |
| **Game Boy Advance** games on Nintendo's standard sound engine, which is most of the library | Full track list |
| **Pokemon Gold, Silver and Crystal** | Full track list |
| **Super Mario Advance 2** (USA) | Full track list |
| Everything else | Live mode |

**Live mode** boots the game and plays whatever it plays by itself, such as the title theme. Start, A and B are
there to nudge a game past its title screen.

Confirmed by ear so far: Pokemon FireRed, Pokemon Crystal, Super Mario Advance 2 and Kingdom Hearts: Chain of
Memories. Kirby: Nightmare in Dream Land and Advance Wars are reported working. If a game misbehaves, please
[open an issue](https://github.com/SebbyTeaDev/GB-Radio/issues) with its name and the code shown next to the
system name.

<details>
<summary><b>Why not every game?</b></summary>

<br>

A cartridge has no music files. It holds the game's sound engine, a table of songs and the engine's own note
data. Most Game Boy Advance games share one engine, so one piece of code covers them. Game Boy and Game Boy
Color games each have their studio's own engine, and each needs its own small module
([`src/tracks/gen2.ts`](src/tracks/gen2.ts) is one). A few GBA games have one-off engines, handled by per-game
recipes in [`src/tracks/recipes.ts`](src/tracks/recipes.ts).

</details>

## See what it is doing

<img align="right" src="docs/images/loading.png" width="330" alt="GB Radio listing each loading step with a tick: reading the cartridge, finding 102 tracks, starting the sound engine, identifying the game, fetching the box art, naming the tracks">

While a cartridge loads, the display lists each step and what it found:

- **Reading the cartridge**, checked against the Operator's own checksum
- **Finding the music**, and which engine it recognised
- **Starting the sound engine**
- **Identifying the game** and **fetching its box art**
- **Naming the tracks**

Old cartridge contacts are flaky. A chunk that fails is read again, and a cartridge only counts as removed
after several bad checks in a row, so a 32 MB game reads through without restarting.

<br clear="right">

## Track names

Song titles are not stored on a cartridge, so GB Radio keeps them in [`names/`](names/README.md): one small
JSON file per game. **18 games** are covered so far.

> **Adding names is the easiest way to contribute.** The track list shows each song's number, and the
> [guide](names/README.md) explains the format. A partial list is welcome.

The current names were imported from fan decompilation projects. They are descriptive labels ("Pewter",
"Vs. Gym Leader"), not official soundtrack titles.

## Box art and privacy

With **Look up the game's name and box art online** on (the default, in Settings):

- The game is named from the public No-Intro lists in
  [libretro-database](https://github.com/libretro/libretro-database), matched by a checksum of the cartridge.
  The whole list is downloaded and searched on your computer.
- The box art comes from [libretro-thumbnails](https://github.com/libretro-thumbnails). Fetching the picture
  tells GitHub which game is in the slot.

Turn the setting off and nothing leaves your computer. The radio plays the same, without the name and picture.

## Controls

| | |
| --- | --- |
| **Playback** | Play/pause, previous, next, shuffle, repeat (all, one, off), volume, mute, and a clickable track list |
| **Keys** | <kbd>Space</kbd> play/pause · <kbd>←</kbd> <kbd>→</kbd> previous/next · <kbd>S</kbd> shuffle · <kbd>R</kbd> repeat · <kbd>M</kbd> mute. Media keys work too |
| **Sideways consoles** | On the Advance and Micro the controls sit like the hardware: a d-pad for track and volume, **A** for play/pause, **B** for shuffle |
| **Tray** | The icon next to the clock shows what is on air and has play/pause, next, previous and quit |

There is no seeking within a track: the music is generated live by the game's engine, not read from a
recording.

## How it works

```mermaid
flowchart LR
    C["Cartridge"] --> O["GB Operator"]
    O -->|"Operator SDK, read-only"| R["Read into memory<br>and verify"]
    R --> F{"Sound engine<br>recognised?"}
    F -->|"yes"| T["Install a tiny track player<br>in place of the game's start-up"]
    F -->|"no"| L["Boot the game as it is"]
    T --> M["mGBA core"]
    L --> M
    M --> S["Speakers"]
```

GB Radio plays a track by running the cartridge's own sound engine on one song. The game gets a tiny
replacement start-up program that starts the engine, plays song N and does nothing else, so what you hear is the
real engine and the real music data, without the game.

<details>
<summary><b>Where things are in the code</b></summary>

<br>

| Part | File | What it does |
| --- | --- | --- |
| Watcher | [`src/operator/watcher.ts`](src/operator/watcher.ts) | Polls the slot, reads a new cartridge into memory, checks it against the Operator's CRC-32 |
| Header | [`src/cart/header.ts`](src/cart/header.ts) | Reads the game's title, code and system |
| GBA tracks | [`src/tracks/mp2k.ts`](src/tracks/mp2k.ts), [`gbaPlayer.ts`](src/tracks/gbaPlayer.ts) | Finds the standard GBA engine and its song table, sorts music from sound effects; the track player all GBA engines share |
| GBA one-offs | [`src/tracks/recipes.ts`](src/tracks/recipes.ts) | Per-game recipes for games with an engine of their own |
| GB tracks | [`src/tracks/gen2.ts`](src/tracks/gen2.ts), [`gbPlayer.ts`](src/tracks/gbPlayer.ts) | One module per Game Boy engine, plus the track player they share |
| Station | [`src/radio/station.ts`](src/radio/station.ts) | Shuffles, times, fades and advances tracks |
| Radio | [`src/radio/player.ts`](src/radio/player.ts) | Runs the game in mGBA and plays its sound |
| Names | [`src/names/`](src/names), [`names/`](names) | Track names per game |
| Themes | [`src/ui/themes.ts`](src/ui/themes.ts) | Console colours, and colours taken from box art |
| Desktop app | [`electron/main.cjs`](electron/main.cjs) | The frameless window, tray icon and Operator permission |

</details>

## Build it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm run app        # build and open the desktop app
```

Or run it in a browser, which needs Chrome or Edge on a desktop:

```
npm run dev        # then open http://localhost:5173 and click Connect Operator
```

<details>
<summary><b>Tests, installers and releases</b></summary>

<br>

```
npm test             # unit tests
npm run selfcheck    # launches the desktop app and has it check itself (after npm run build)
npm run check        # asks the Operator for its firmware and what is in the slot
npm run dist:win     # Windows installer in release/   (run on Windows)
npm run dist:mac     # Mac .dmg and .zip in release/    (run on a Mac)
```

Every push and pull request runs the tests, a check that no game data has been committed, and the desktop app's
self-check on Windows ([`ci.yml`](.github/workflows/ci.yml)).

**Releasing.** Set `"version"` in `package.json`, commit and push, then tag that commit and push the tag:
`git tag v0.2.0 && git push origin v0.2.0`. [`release.yml`](.github/workflows/release.yml) runs the tests,
builds the Windows installer, attaches it with its checksum to a draft release, and publishes the release once
everything is attached. The Mac build is off until the repository variable `BUILD_MAC` is `true` and the
signing secrets named in the workflow are set.

**Signing** is not set up, because it needs your own certificates:

- **Mac:** build on a Mac with your Developer ID Application certificate in the keychain; electron-builder
  finds it. For notarisation set `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`.
- **Windows:** unsigned builds run, but SmartScreen warns on first launch. Signing needs a code-signing
  certificate (a certificate authority's, Azure Artifact Signing, or SignPath's free programme for open-source
  projects).

**Icon and screenshots.** The icon is [`build/icon.svg`](build/icon.svg); `npm run icons` re-renders the PNGs.
`node scripts/make-screenshots.mjs` retakes this page's screenshots from the real app, staged without a
cartridge.

**Working on a new game's engine** needs a copy of the cartridge to study. `node scripts/dev-dump.mjs` reads
one into `.cache/`, which is git-ignored. Never commit or share it.

</details>

## Credits

- [Epilogue](https://www.epilogue.co) for the GB Operator and its open SDK
- [mGBA](https://mgba.io) by endrift, and Nicholas VanCise's
  [WebAssembly build](https://github.com/thenick775/mgba/tree/feature/wasm)
- [saptapper](https://github.com/loveemu/saptapper) by loveemu, whose way of locating the GBA engine's
  functions this project follows
- The [pret](https://github.com/pret), [zeldaret](https://github.com/zeldaret),
  [SAT-R](https://github.com/SAT-R), [FireEmblemUniverse](https://github.com/FireEmblemUniverse) and
  [katam](https://github.com/jiangzhengwenjz/katam)
  decompilation projects, the source of the track names
- [libretro](https://github.com/libretro) for the game lists and box art collection

## Licence

GB Radio's own code is under the [MIT License](LICENSE). The app also contains the Epilogue Operator SDK and
mGBA under their own licences; see [THIRD-PARTY.md](THIRD-PARTY.md).

Use it with cartridges you own. This project ships no game software. Not affiliated with or endorsed by
Epilogue or Nintendo; product names are trademarks of their owners.
