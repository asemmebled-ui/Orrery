# Orrery: plan

A personal Windows (x64) desktop toolbox. 64 tools, offline wherever possible.
Priorities, in order: every tool works, it is fast to use, it looks distinctive.

## Architecture

```
src/
  shared/     types, IPC contract (zod), categories, search, themes list. No Node, no DOM.
  main/       window, tray, hotkey, protocol, IPC, job queue, JSON store, output handling
  worker/     utility process that loads tool backends and runs one job at a time
  preload/    the only bridge; exposes a typed `window.orrery`
  renderer/   React shell: star chart, list, palette, tray, tool frame, settings
  tools/<id>/ manifest.ts, plus ui.tsx (renderer) and backend.ts (worker) once built
```

**Plugins.** Folders are found with `import.meta.glob`. A folder with only a manifest is a tool not yet built:
it is shown as a hollow star, says "Not built yet", and cannot be opened. Adding `ui.tsx` makes it live.

**Jobs.** `main/jobs.ts` owns the queue. Each running job gets its own Electron utility process, so heavy or
crashing work never touches the UI or the main process. Lanes limit concurrency (cpu 2, net 3, light 4, ai 1).
Cancel aborts a signal in the worker; if it has not stopped in 4 s the process is killed. Partial output is removed
by the main process, so cleanup happens even after a crash.

**Output.** `worker/output.ts` reserves the final name with an exclusive create, writes to a temporary
sibling, then renames over the reservation. Originals and existing files can never be overwritten.

`ctx.folder(name)` makes a new folder for tools that write a set of files. It is removed again if the job fails while it is empty.

**Models.** `shared/models.ts` lists each model with its address, size and SHA-256. `worker/models.ts` fetches one on first use into
`%APPDATA%\Orrery\models`, can carry on after a stop, and checks the sum before unpacking. Settings shows the space used and removes them.

**Downloads.** `worker/ytdlp.ts` holds one engine (`fetchInto`) for all five download tools. The playlist tool decides what was saved by looking in
the folder, not by trusting reports, so one missing item is named and the rest are kept.

**Video and audio.** `worker/codecs.ts` reads files, picks encoders and falls back to the processor when the graphics card refuses.
`components/Media.tsx` holds the player, transport, waveform and turned video stage that the tools share.

**Recording.** The window captures and encodes, because only Chromium can take the PC's sound. `main/recorder.ts` writes each second straight to disk and
hands out a screen only after Orrery's own button was pressed. The session lives outside the screen, so leaving the tool does not stop it.

**A person's own files.** Renaming and moving go through `worker/moves.ts`: the whole plan is checked and written to `%APPDATA%\Orrery\undo` first,
nothing is ever replaced, a failure puts everything back, and it can be undone later. Removing goes only through `files:trash` in main, which names the
files, asks, and uses the Recycle Bin. `shared/guard.ts` lists what is never removed or sorted.

**Small windows.** The screenshot overlay and the timer (`main/panels.ts`) have their own pages and their own small preload. Main checks which window asks.

**Storage.** One zod-validated JSON file, written atomically. A damaged file is set aside, not deleted.

**Security.** contextIsolation on, nodeIntegration off, sandbox on, custom `app://` origin with a strict CSP header,
IPC checked for sender and shape, navigation and new windows denied, permissions denied by default. Binaries are
launched with argument arrays and `shell: false`. Previews use `app://media/<token>`; only described files get a token.

## Decisions

| Decision | Why |
|---|---|
| TypeScript 6.0, not 7 | typescript-eslint does not support 7 yet |
| JSON store, not SQLite | Small data, no native module to rebuild. Clipboard history can revisit this |
| ffmpeg from gyan.dev (GitHub mirror) | The Windows build linked from ffmpeg.org, with published SHA-256 |
| Deno bundled with yt-dlp | yt-dlp needs an external JavaScript runtime for YouTube; Deno is its default |
| Window controls are the native overlay, recoloured | Keeps Windows 11 snap layouts and accessibility |
| Star positions belong to the category figure | A new tool takes the next point, or an automatic one, so no central edit |
| Closing hides to the tray (can be turned off) | The global hotkey only works while the app is running |
| Icons are path data in each manifest | One engraved style, and a tool stays self-contained |
| Resizer and Checksum built early | They prove the pipeline (batch files out, and text out) before the shell review |
| Quick lookups ("queries") are separate from jobs | Previews and link lookups must not wait in the queue or fill the jobs list |
| Updated yt-dlp lives in `%APPDATA%\Orrery\bin` | The install folder may be read-only. The newer of the two copies is used |
| Unfinished downloads are kept for 7 days | Cancel or a lost connection can carry on later. Kept in `%APPDATA%\Orrery\unfinished` |
| yt-dlp ignores its own settings files and plugins | Nothing else on the PC can change what a download does |
| Download sizes prefer H.264 at the chosen resolution | It plays almost everywhere. Above 1080p YouTube only offers VP9 or AV1 |
| "10 MB" means 10,000,000 bytes | The smaller of the two meanings, so a file fits under either limit |
| libheif-js (LGPL-3.0) reads iPhone photos | sharp's ready-made build leaves HEIC out |
| PDFium (`@hyzyla/pdfium`) draws PDF pages in jobs | The window's PDF.js needs a browser canvas; PDFium runs in a worker and is what Chrome uses |
| tesseract.js with the English "best" data, bundled | Works offline from the first start. It gives word positions, which a searchable PDF needs |
| ExifReader shows details, and our own code removes them | Removing by re-saving would lose quality. Ours cuts the blocks out, so the pixels do not change |
| Redact defaults to a solid box | Blurred or pixelated text can sometimes be recovered. The tool says so |
| BiRefNet lite removes backgrounds | Good edges with an MIT licence. Many others forbid some uses |
| It runs on the processor, with the runtime's memory pool off | Measured: 6 GB at its peak, not 12 GB. The graphics route was slower and used more |
| A cutout is kept until the app closes | Saving after a preview does not repeat ten seconds of work |
| Real-ESRGAN's own program does the enlarging | It uses the graphics card through Vulkan, whichever brand it is |
| The upscaler reaches folders with non-English names through a temporary link | The program crashes on them. The link is in ProgramData, has a plain name, and is removed after each picture |
| Real-ESRGAN's checksum is our own | The project publishes none. It is pinned to the file fetched on 2026-12-22, so a changed file is refused |
| The converter copies streams that fit | It takes seconds and loses nothing. Encoding is only for what the new format cannot hold |
| Graphics card encoders are tried with a real encode | Drivers list encoders that do not work. NVIDIA, Intel and AMD are tried in that order |
| No AV1 encoding | The bundled ffmpeg only has the very slow encoder |
| GIFs use two passes and are limited to 60 seconds | The first pass finds the best 256 colours. Longer GIFs become enormous |
| Volume is changed by plain gain when it can be | Nothing else about the sound changes. A limiter is added only when peaks would clip, and the result is measured and corrected |
| Recordings are captured by Chromium, not ffmpeg | ffmpeg cannot record what the speakers play on Windows |
| Orrery is hidden from recordings with Windows' own protection | The controls can stay open without being in the picture |
| Covers in sound files are cut square | Music players expect it, and video sites only have wide pictures |
| Locked files use scrypt and AES-256-GCM from OpenSSL, through Node | Vetted, already there, no extra library. The format is described in `file-encryption/vault.ts` and one test opens it without Orrery's code |
| Archives are listed and checked before unpacking | Entries that leave the folder, and links, are never handed to 7-Zip at all |
| Passwords go to 7-Zip and qpdf through their input | Other programs can read command lines |
| The calculator and units are our own code | Nothing typed is ever run as a program |
| Regular expressions run in a worker that is ended after 1.5 seconds | Some patterns would otherwise freeze the window for years |
| Markdown maths is drawn as MathML | It needs no inline styles, which the page rules forbid |
| Clipboard history deletes for good, and is locked with Windows' own encryption | It can hold private things. The Recycle Bin would keep them |
| Clipboard marks are tested in a separate window station | It has a clipboard of its own, so the person's is never touched |
| The timer runs in the main process | It keeps time with every window closed |
| Job history leaves out any job whose settings hold a password, and every tool that sees private text | The file is plain text on the disk |
| Presets never hold a file's page numbers, times, crop or sign-in browser | They belong to one file or one moment |
| The Explorer entry is written with `reg.exe` under the person's own keys, only after a question that lists them | No administrator rights, and two keys are easy to take back. The uninstaller removes them too |
| Explorer starts one copy for each file, and each passes its file to the first copy as data | Windows may reorder a command line |
| Every window test audits what is on screen with axe-core | Accessibility cannot slip back unnoticed |
| The portable program has our own launcher (`build/portable.nsi`) | electron-builder's lets a second launch delete the files of the first. Its per-launch setting deletes `\app` on the drive instead |
| The model runtime ships its own Visual C++ files | Not every PC has them |
| Live-site tests are separate (`npm run test:live`) | Sites and connections have bad days. The main suite uses a small local server |

## Known limits

- PDF merge, split and organise do not carry bookmarks over.
- OCR reads English only, and makes mistakes with poor scans, handwriting and decorative letters.
- A signature in Annotate is a picture. It is not a certificate-based digital signature.
- Emoji cannot be written into a PDF, and XFA forms cannot be filled.
- Compress PDF shows no preview for files over 80 MB. It still compresses them.
- The background remover needs about 6 GB of free memory for a moment, and struggles with fine hair and glass.
- The background remover cannot stop in the middle of a picture by itself. The app ends it within about 4 seconds of Cancel.
- The upscaler needs a graphics card with Vulkan. It invents detail, so it cannot reveal what was not there.
- Fast trim can only begin on a key picture. The timeline shows where that is before you cut.
- Exact trim and Compress leave out subtitles, and turn HDR into ordinary colour.
- Reading cookies from Chrome and Edge often fails, because they encrypt them for themselves. Firefox works best.
- ZIP passwords can only use plain English characters. That is a limit of the format. 7z takes any.
- Only Orrery can open files it has locked.
- The duplicate finder and disk map skip or ignore files kept only in the cloud.
- Clipboard history keeps text only. A password from a program that does not mark it would be kept.
- Windows lets no program take a picture of copy-protected video. It is black in screenshots.
- The Markdown editor does not load pictures.
- Live streams cannot be downloaded until they have ended.
- Reddit and Vimeo asked for a sign-in in December 2026. Only one link was tried on each. TikTok, Instagram, Twitch, SoundCloud and others worked without one.
- Lists are cut at 500 items. The interface says so.
- FLAC from a website is no better than the compressed sound the site had.
- Subtitles made of pictures (DVD, Blu-ray) only fit in MKV. They cannot be turned into text.
- The preview of burned-in subtitles is very close, not identical, and ASS files look plainer in it.
- Only the first sound track is used when a video is edited, joined, or has its sound extracted. The converter keeps them all.
- A recorder region is drawn on a still picture of the screen, not on the screen itself. Copy-protected video records as black.
- Recordings are a little choppy in their first second. Asking for 60 pictures a second on a 4K screen gave about 46 on the test PC; 30 gave 29 to 30.

## Phases

- [x] 1. Foundation: scaffold, security, plugins, job queue, file handling, setup script
- [x] 2. Design system and shell. **Pause for review**
- [x] 3. Most-needed tools: 1, 2, 4, 13, 14, 15, 26, 27, 32, 33, then a packaged build
- [x] 4. Rest of PDF and Images
- [x] 5. Rest of Downloads, Video and audio
- [x] 6. Files, Text and code, Everyday
- [x] 7. Polish: chaining, presets, history, shortcuts, performance, accessibility, installer
