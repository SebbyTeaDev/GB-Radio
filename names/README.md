# Track names

A cartridge does not store the titles of its songs, so GB Radio keeps them here: one JSON file per game.
Games without a file show numbered tracks. Adding or fixing names is the easiest way to contribute.

## The format

```json
{
  "game": "Pokemon FireRed / LeafGreen",
  "codes": ["BPR", "BPG"],
  "source": "Where the names came from",
  "tracks": {
    "256": "Heal",
    "314": "Pewter"
  }
}
```

- **`game`**: the game's name, for people reading the file.
- **`codes`**: the first three letters of the game code. GB Radio shows the code next to the system name when
  the cartridge is on air ("Game Boy Advance · BPRE" → `BPR`). The fourth letter is the region; leaving it out
  makes one file cover every region. A file can list several codes when games share a soundtrack.
- **`titles`**: for early Game Boy games with no game code, the title GB Radio shows before it has looked the
  game up (for example `"POKEMON RED"`). Use this instead of `codes`.
- **`tracks`**: song number → name. The song number is the game's own, shown as `#314` at the right of each
  row in the track list. It is not the row's position in the list.

Files go in `gba/` or `gb/` (Game Boy and Game Boy Color), named after the game in lower case with dashes.

## Adding names for a game

1. Put the cartridge in and note its code and the `#` numbers in the track list.
2. Create the file, or open the existing one.
3. Listen, and fill in names against the numbers. A partial file is fine; unnamed songs stay numbered.
4. Run `npm test`. It checks every file in this folder.

Names should describe the song or use its commonly known title, in title case, at most 80 characters. Please
do not paste in lyrics or long text, and say in `source` where a list came from.

## Imported names

`node scripts/import-names.mjs` fills files from fan decompilation projects, which list each game's songs in
cartridge order under descriptive labels (`MUS_CYCLING` becomes "Cycling"). These are the decompilers'
descriptions, not official soundtrack titles, so corrections are welcome. A re-import only adds missing songs:
names already in a file are kept.
