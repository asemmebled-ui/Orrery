# Orrery

64 everyday tools for Windows in one app: PDF, pictures, downloads, video and sound, files, text, and small helpers. Your files stay on your PC. There are no accounts, no telemetry and no uploads.

**[Download it from Releases](https://github.com/asemmebled-ui/Orrery/releases)**

![The star chart, where every star is a tool](docs/chart.png)

| | |
|---|---|
| ![Adjusting a picture](docs/image-adjust.png) | ![Adding subtitles to a video](docs/video-subtitles.png) |
| ![Making a GIF](docs/gif-maker.png) | ![One of the five themes](docs/theme-uranohoshi.png) |

## What is in it
- **PDF:** view, unlock with the password, protect, merge, split, organise, compress, to and from images, OCR, annotate and sign, watermark
- **Images:** resize, crop, convert, compress, remove backgrounds, upscale, adjust, watermark, metadata, redact, collage, icons, text from pictures
- **Downloads:** video and sound from YouTube, X and many other sites, and playlists
- **Video and audio:** convert, trim, compress to a size, GIFs, crop and rotate, soundtracks, join, subtitles, loudness, screen recorder
- **Files:** bulk rename, duplicates, disk map, ZIP, 7z and RAR, checksums, folder organiser, encryption
- **Text and code:** compare, JSON, YAML, CSV and XML, Markdown, regular expressions, encoding, cleaning, QR codes, passwords, time zones
- **Everyday:** colours, screenshots, clipboard history, units, calculator with graphs, notes, focus timer

## Install
Needs 64-bit Windows 10 or 11.

- **`Orrery-Setup-0.1.1.exe`** is best for most people. It installs for you alone and needs no administrator rights.
- **`Orrery-Portable-0.1.1.exe`** needs no installing, but unpacks itself each time. It takes 10 to 30 seconds to open and needs about 1.2 GB of free space while it runs.

The files are not signed, so Windows will probably say “Windows protected your PC”. **More info**, then **Run anyway**, opens it. The release page lists the SHA-256 of each file, so you can check that yours is the same.

Uninstall it from Windows Settings. That also removes the right-click entry and the start with Windows. Your files, and what is in `%APPDATA%\Orrery`, stay.

**This is an early version.** So far it has only run on one PC with Windows 11. If something fails, please open an issue. `PROGRESS.md` lists the known gaps.

## Use it responsibly
Download only what you have the right to. Orrery does not get around copy protection, and does not crack passwords.

When it goes online: to look up and download links you paste, to update yt-dlp when you press Update, and to fetch two models (270 MB) the first time a tool needs one.

## First steps
- Drop a file anywhere: the tools that can use it light up. **Ctrl+K** finds a tool by what it does, and **?** lists every shortcut.
- **Send to…** under a result passes it to the next tool. **Jobs**, at the bottom right, keeps earlier jobs so you can run them again.
- In Settings: theme, output folder, hotkeys, start with Windows, and “Open in Orrery” for Explorer. The last one is off until you turn it on.
- Clipboard history is off until you turn it on in its tool.

## Run from source
```powershell
npm install
npx install-electron --no
npm run setup
npm run icons
npm run dev
```
`setup` downloads ffmpeg, qpdf, yt-dlp, Deno and 7-Zip from their official releases and checks each SHA-256.

## Check
- `npm run check`: types, lint and unit tests
- `npm run test:ui`: the real app, driven by Playwright
- `npm run setup:models`: fetches the two models (270 MB) that some tests use. Without them those tests are skipped
- `npm run test:live`: downloads from real sites, and a model from GitHub. Needs internet, and can fail when a site changes
- `npm run pack`, then `npm run test:packaged`: the same tests on the packaged program
- `npm run dist`, then `npm run test:portable`: opens the portable program twice and checks that the first copy still works
- `npm run shots`: pictures of every main screen, saved in `screenshots/`

## Build
- `npm run pack`: unpacked program at `dist/win-unpacked/Orrery.exe`
- `npm run dist`: installer and portable exe in `dist/`

## Update the bundled programs
Change the version, address and SHA-256 in `scripts/binaries.json`, then run `npm run setup`.

yt-dlp can also be updated inside the app: open a downloader and press **Update**.

## Add a tool
Add one folder in `src/tools/`. See `CLAUDE.md` for the three files it can hold. Nothing else needs editing.

## Where things are
Settings: `%APPDATA%\Orrery\orrery.json`. Output: `Downloads\Orrery`, unless changed in Settings.
Tool status: `PROGRESS.md`. Design and decisions: `PLAN.md`.

Unfinished downloads: `%APPDATA%\Orrery\unfinished`, removed after 7 days.
Notes: `%APPDATA%\Orrery\notes`, one Markdown file each. Undo records: `%APPDATA%\Orrery\undo`.
Earlier jobs: `%APPDATA%\Orrery\history.json`, without any passwords. Turn it off in Settings. Clipboard history: `clipboard.bin`, locked to your Windows account. Focus timer: `focus.json`.
Models: `%APPDATA%\Orrery\models`. They are fetched the first time a tool needs one. Remove them in Settings.

## Using the code
The code is here to read, and to see what the app does. It has no open-source licence, so please ask before reusing it. The programs and packages inside keep their own licences, in `licences/`.

## Fonts
IM Fell Double Pica, Atkinson Hyperlegible Next and Spline Sans Mono, all under the SIL Open Font License.

## Other people's work
Every licence is in `licences/`, and travels with the program. `npm run licences` collects those of the packages. When a bundled program is updated, update its text and `Read me first.txt` too.
ffmpeg, qpdf, yt-dlp, Deno and 7-Zip are separate programs under their own licences. HEIC photos are read with libheif (LGPL-3.0).
Barcodes are read with zxing-cpp through zxing-wasm (Apache-2.0 and MIT). Passphrases use the EFF large word list (CC BY 3.0 US).
Text tools use marked, KaTeX, qrcode, Papa Parse and fast-xml-parser (MIT), DOMPurify (Apache-2.0 or MPL-2.0), yaml (ISC) and diff (BSD-3-Clause).

Text is read with tesseract.js and its English data (Apache-2.0), PDF pages are drawn with PDFium (BSD-3-Clause and Apache-2.0),
photo details are read with ExifReader (MPL-2.0), and models run on ONNX Runtime (MIT).
The models are BiRefNet lite (MIT) and Real-ESRGAN (BSD-3-Clause; its Vulkan program is MIT).
