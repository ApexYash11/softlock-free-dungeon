<h1 align="center">Softlock-Free Dungeon</h1>

<p align="center"><b>It knows you're dead before you do.</b><br>
A new dungeon every day, free in your browser. The solver is written in <a href="https://github.com/anomalyco/blood">Blood</a>.</p>

<p align="center"><a href="https://softlock-free-dungeon.vercel.app"><b>Play today's dungeon</b></a> &nbsp;|&nbsp; <a href="https://softlock-free-dungeon.vercel.app/?seed=12">Try the one below</a></p>

<p align="center"><a href="https://softlock-free-dungeon.vercel.app/?seed=12"><img src="docs/gameplay.gif" width="440" alt="A hooded figure crosses a stone dungeon as cracked floors fall away behind it. It picks up the key, then the game reveals that escape has been impossible since move 11."></a></p>

Get the key, open the door, reach the stairs. Cracked floors fall once you step off them, so one wrong move can make escape impossible. After every move the game searches every position you could still reach. If you're doomed, it won't say so unless you ask.

Every dungeon is proven escapable before you see it. In the one above, 94% of the 1,540 reachable positions are already lost.

## Watch the walkthrough

[![Play the walkthrough: the board marks the move that made escape impossible](docs/walkthrough.jpg)](https://cdn.jsdelivr.net/gh/ApexYash11/softlock-free-dungeon@c3cd4f8/docs/walkthrough.mp4)

68 seconds, narrated and subtitled: getting trapped, rewinding, escaping and sharing the result.

## How to play

- **Move:** arrow keys or WASD, swipe, tap a neighbouring tile, or use the on-screen arrows.
- **Am I doomed?** If you are, the run ends and the board marks the move that did it. You can rewind to just before it.
- **If you never ask:** the run ends when you have nowhere to step, or 20 moves after the fatal one.
- **Share card:** undos, rewinds, checks and using the route all count.
- **Daily dungeon:** the seed is the UTC date (`20261231`), so it changes at 05:30 in India. `?seed=42` opens a specific dungeon.
- **Streak:** daily wins in a row without showing the route, stored only in your browser.

## Where Blood is used

The rules, generator and search are written in [Blood](https://github.com/anomalyco/blood) and compiled to `web/dungeon.wasm` (15 KB, no host imports). JavaScript handles drawing, sound, input and sharing.

| Path | Role |
|---|---|
| `core/dungeon.blood` | Rules, search, doom detection, route verification |
| `core/generate.blood` | Judging boards, seeded generation, WebAssembly exports |
| `core/dungeon_tests.blood` | Blood unit tests |
| `web/core.js` | Copies bytes in and out of the module |
| `test/core.test.mjs` | Checks the shipped module against a separate JavaScript model of the rules |

**After every move,** Blood visits every position still reachable, then works back from the exit to find which are doomed. That is the live search readout, and it is how the game knows your fatal move.

**For every seed,** Blood draws 600 dungeons and keeps the highest-scoring one that:

1. has exactly one start, key, door and exit;
2. has an escape route of at least 18 moves that passes a move-by-move replay;
3. cannot be escaped without opening the door;
4. cannot be escaped by any route that would be shortest if the cracks did not matter;
5. has at least three points on its shortest route where a legal move dooms you.

If none passes, it keeps drawing, up to 20,000, then reports an error rather than showing an unverified dungeon.

## Run it

Needs Node 20 or newer. There is nothing to install.

```sh
npm start        # http://127.0.0.1:4173
npm test         # tests the shipped WebAssembly module
```

`web/` is a complete static site, so any static host can serve it. Opening `index.html` as a file will not work.

## More

<details>
<summary><b>Rebuild the Blood core</b></summary>

Only needed after changing `core/`. `build:core` refuses any other Blood version.

| Tool | Version | SHA-256 of the Windows x86-64 archive |
|---|---|---|
| [Blood](https://github.com/anomalyco/blood/releases/tag/v0.0.28) | 0.0.28 | `096ab95093b94792736121437f43f5eed7a240d14030196c126db79dd1f6aa0b` |
| [wasi-sdk](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35) (Clang 23.1.6) | 35.0 | `1b7b1a913800d15a033e70ec0d2ea5809023e683e08d0d57fd88c752545935ab` |

```powershell
$env:BLOOD = "C:\tools\blood\bin\blood.exe"
$env:BLOOD_CC = "C:\tools\wasi-sdk\bin\clang.exe"
$env:BLOOD_WASM_LD = "C:\tools\wasi-sdk\bin\wasm-ld.exe"
npm run build:core
npm test
```

The build optimises for size because Blood warns that this Clang version can miscompile loops at `--opt 3`.

</details>

<details>
<summary><b>Sharing and hosting your own copy</b></summary>

Cards, copied links and X drafts always use the public address, even from a local copy. To host the game elsewhere, change `SITE` in `web/seed.js` and the addresses in `web/index.html`.

**Share on X** opens a draft; nothing is posted until you press Post. Attach the share card yourself, because a link cannot add an image to a draft.

Every link shows the same preview image, `web/og-2.png`; one per seed would need a server. X caches previews, so rename the file if you change it.

</details>

## Known risks

- **Blood is pre-alpha.** A later version may not compile this source. The checked-in module is unaffected.
- **Generator changes break old links.** A test pins seed `20261231` to catch this.
- **Results are not proof.** Times, moves and streaks are local and unsigned, so a card can be faked.

## Fonts

Grenze and Grenze Gotisch, under the SIL Open Font License. The licences are in `web/fonts/`.
