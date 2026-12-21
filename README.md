# GB Radio

Turns the cartridge in an [Epilogue GB Operator](https://www.epilogue.co/product/gb-operator) into a radio
station. Plug in a Game Boy, Game Boy Color or Game Boy Advance cartridge and its soundtrack goes on air, track
by track; pull it out and the station goes quiet.

It runs as a desktop app (Windows, Mac) or in a browser. The Operator is reached with Epilogue's official
[Operator SDK](https://www.epilogue.co/developers), and the sound comes from the
[mGBA](https://mgba.io) core compiled to WebAssembly.

## Requirements

- GB Operator on firmware 10.1.0 or newer. [Playback](https://www.epilogue.co/software/playback) installs the
  update; no other driver is needed
- Playback closed: only one program can use the Operator at a time
- Node.js 20 or newer, to build and run it
- For the browser version: Chrome or Edge on a desktop (WebUSB / Web Serial)

## Run in a browser

```
npm install
npm run dev
```

Open http://localhost:5173, click **Connect Operator** once and pick the device. After that the page reopens the
Operator by itself, and swapping cartridges retunes the radio.

## Desktop app

The same radio runs as a Windows or Mac app (Electron, `electron/main.cjs`). In the app the Operator is allowed
up front, so there is no device picker and no click to connect: plug in, insert a cartridge, and it plays.
The app has no window frame: the console is the window. Its outline follows the console shape in use, it is
dragged by its body, and it has its own minimise and close buttons.

```
npm run app        # build the page and open it in the app window
npm run dist:win   # Windows installer in release/   (run on Windows)
npm run dist:mac   # Mac .dmg and .zip in release/    (run on a Mac)
```

The app keeps playing when minimised, and a cartridge put in while it is out of sight goes on air by itself.
It has an icon in the notification area: its tooltip says what is on air, and its menu has play/pause, next,
previous, show and quit. By default closing the window hides the radio to that icon and it keeps playing
("Close to the tray" in Settings); quit from the icon's menu.

The icon is `build/icon.svg`; `npm run icons` re-renders the PNGs after editing it. Alternative designs are in
`build/logo-options/`; `node scripts/make-logo-options.mjs` draws a sheet comparing them at taskbar sizes.

Signing is not set up in the repository, because it needs your own certificates:

- **Mac:** build on a Mac with your Developer ID Application certificate in the keychain; electron-builder
  finds it. For notarization set `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` and add
  `"notarize": true` under `build.mac` in `package.json`.
- **Windows:** unsigned builds run, but SmartScreen warns on first launch. Signing needs a code-signing
  certificate (a certificate authority's, Azure Trusted Signing, or SignPath's free programme for open-source
  projects); electron-builder picks it up from its `win` signing settings.

## How it works

A cartridge has no music files. It holds the game's sound engine, a table of songs (music and sound effects
together) and the engine's own note data. GB Radio plays a track by running the cartridge's own engine on one
song: the game gets a tiny replacement start-up program that starts the engine, plays song N and does nothing
else.

| Part | File | What it does |
| --- | --- | --- |
| Watcher | `src/operator/watcher.ts` | Polls the slot, reads a new cartridge into memory and checks it against the Operator's CRC-32 |
| Header | `src/cart/header.ts` | Reads the game's title, code and system from its header |
| GBA tracks | `src/tracks/mp2k.ts`, `src/tracks/gbaPlayer.ts` | Finds the standard GBA sound engine and its song table, sorts music from sound effects; the track player all GBA engines share |
| GBA one-offs | `src/tracks/recipes.ts` | Per-game recipes for GBA games with an engine of their own |
| GB tracks | `src/tracks/gen2.ts`, `src/tracks/gbPlayer.ts` | One module per Game Boy sound engine, plus the track player they share |
| Station | `src/radio/station.ts` | Shuffles, times, fades and advances tracks |
| Radio | `src/radio/player.ts` | Runs the game in mGBA and plays its sound |

The game is held in memory only while it is on air. The app never writes it to disk.

## What plays as tracks

| Cartridge | Result |
| --- | --- |
| GBA games on Nintendo's standard engine (MusicPlayer2000, "Sappy"): most of the library | Track list, shuffle, skip |
| Pokemon Gold, Silver and Crystal | Track list, shuffle, skip |
| Super Mario Advance 2 (USA) | Track list, shuffle, skip |
| Everything else | Live mode |

**Live mode** boots the game and plays whatever it plays by itself (title theme, attract demo). Start / A / B
nudge games that wait at a title screen.

Game Boy and Game Boy Color games each have their studio's own sound engine, so each engine needs its own
module (see `src/tracks/gen2.ts` for the shape of one). Song titles are not stored on the cartridge; see below
for where names come from.

Tested with: Pokemon FireRed (64 tracks), Pokemon Crystal (102 tracks), Super Mario Advance 2 (45 tracks). Kirby:
Nightmare in Dream Land, Kingdom Hearts: Chain of Memories and Advance Wars are reported working on the
standard engine.

## Controls

Play / pause, previous, next, shuffle, repeat (all, one, off), volume and mute, and a clickable track list.
On the sideways consoles (Advance, Micro) they are laid out like the hardware: a d-pad for track and volume,
A for play/pause, B for shuffle.
Keys: Space, ← →, S, R, M. Keyboard media keys and the system media overlay work as well. Settings are
remembered between visits. There is no seeking within a track: the music is being generated live by the
game's engine, not read from a recording.

## Box art, names and themes

With "Look up the game's name and box art online" on (the default, in Settings), GB Radio names the game and
shows its box art:

- The name comes from the No-Intro game lists in [libretro-database](https://github.com/libretro/libretro-database),
  matched by the checksum of the cartridge's contents. The whole list is downloaded and searched locally.
- The art comes from [libretro-thumbnails](https://github.com/libretro-thumbnails). Fetching the picture tells
  GitHub which game is in the slot.

By default the player takes the shape of the console the cartridge was made for (Game Boy, Game Boy Color or
Game Boy Advance) and its colours from the box art. Settings can instead use that console's standard colour, or
any standard retail colour of the Game Boy, Pocket, Light, Color, Advance, Advance SP and Micro, each with its
own shape (`src/ui/themes.ts`, shapes at the end of `src/style.css`). The colour values are approximations by
eye; special editions are not included.

Track names live in the project, in [`names/`](names/README.md): one small JSON file per game mapping the
game's song numbers to names. 18 games are covered so far (the GBA and Gold/Silver/Crystal Pokemon games, The
Minish Cap, Sonic Advance 1-3, Fire Emblem: The Sacred Stones, Kirby & The Amazing Mirror, Pokemon Pinball and
Mystery Dungeon), imported from fan decompilation projects. Other games show numbered tracks until someone
adds a file; the track list shows each song's number for exactly that purpose. **Adding names is the easiest
way to contribute.**

While a cartridge loads, the display lists each step as it happens: reading the cartridge, finding the music,
starting the sound engine, naming the tracks, looking the game up, fetching the art.

## Development

```
npm test          # unit tests
npm run selfcheck # launches the desktop app and has it check itself (after npm run build)
npm run check     # asks the Operator for its firmware and what is in the slot
node scripts/dev-dump.mjs   # reads the cartridge into .cache/ (git-ignored) for testing the song finder
```

Every push and pull request runs the tests, a check that no game data has been committed, and the desktop
app's self-check on Windows (`.github/workflows/ci.yml`).

### Releasing

1. Set `"version"` in `package.json`, commit and push.
2. Tag that commit and push the tag: `git tag v0.2.0 && git push origin v0.2.0`.

`.github/workflows/release.yml` then runs the tests, builds the Windows installer, attaches it with its
checksum to a draft release, and publishes the release once everything is attached. The Mac build is off until
the repository variable `BUILD_MAC` is `true` and the signing secrets named in the workflow are set.

The way the engine's functions are located follows [saptapper](https://github.com/loveemu/saptapper) by
loveemu, the tool behind most GSF soundtrack rips.

## Licence

GB Radio's own code is under the [MIT License](LICENSE). The app also contains the Epilogue Operator SDK and
mGBA under their own licences; see [THIRD-PARTY.md](THIRD-PARTY.md).

Use it with cartridges you own. This project ships no game software. Not affiliated with or endorsed by
Epilogue or Nintendo.
