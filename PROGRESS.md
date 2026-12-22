# Progress

Last updated: 2026-12-22. **All seven phases are done: all 64 tools verified.**

Status values: `todo`, `working`, `verified` (section 8 of the spec is met), `blocked: reason`.

## Next steps
None planned. The gaps below are what a person still has to try.

## Final check, 2026-12-22
- Types and lint clean. 386 unit tests and 69 window tests pass, the window tests on the packaged app.
- The installer was run once, into a temporary folder: installed in 13 s, the window opened in 0.5 to 0.9 s, and uninstalling removed the program, its shortcuts and its entry in Windows.
- Every screen passes the WCAG 2.2 A and AA checks that axe-core can make, in all five themes when empty, and with files in it in three. Every control can be reached with Tab. No screen reader was tried.

## Fixed after release
- 0.1.1: opening the portable program a second time deleted most files of the first copy, so tools failed with “This took too long”. `npm run test:portable` now covers it, also when it is clicked again while still unpacking.

## Known gaps
- Orrery has only run on this one PC. It has not been tried on a clean Windows, or on Windows 10.
- Not checked by hand or by a test: tray menu, global hotkey over other programs, start with Windows, click sounds, real Explorer drag (tests simulate the drop with real files), clipboard copy of output files.
- "Use my sign-in" in the downloaders has not been tried with a real browser, because that would read someone's own cookies.
- “Open in Orrery” in Explorer has not been added for real, because that changes the registry. Its commands were tested against a stand-in, and passing files over was tested with the real program. The same goes for the uninstaller removing it.
- Opening the screen recorder can hold the window still for about a second, while Windows copies large screens. Listing windows takes about 3 seconds with many open.
- The unpacked app is about 770 MB, mostly ffmpeg, Deno and Electron. The installer is 269 MB and the portable exe 244 MB. The portable one takes 10 to 30 seconds to start, because it unpacks itself each time.
- Tests that use the graphics card or many windows can time out when the PC is very busy. On 2026-12-22, with a game running and two suites at once, one upscaler test and two PDF window tests hit their 60 second limits. They passed when run again. The exact cause was not found.
- Encoding on a graphics card has been tried on NVIDIA in the app, and on Intel with the same settings outside it. AMD is untested, and falls back to the processor if it fails.
- The recorder's stop keys (Ctrl+Shift+F9) were tested by sending their signal, not by pressing them. A real microphone was not tried.
- The screenshot keys and the colour picker were tested up to the point where a person presses or clicks. The overlay was tried on a small pretend screen, not over two real ones.
- The Recycle Bin was replaced by a stand-in in every test, so nobody's own files could be touched.
- The focus timer's notification has not been seen on screen, only the change it announces.
- The upscaler has only been tried on one graphics card (NVIDIA RTX 4080).
- The app is not code signed, so Windows SmartScreen may warn when the installer is first run.

## Tools
| # | Tool | Folder | Category | Status |
|---|---|---|---|---|
| 1 | PDF viewer | pdf-viewer | pdf | verified |
| 2 | Unlocker | pdf-unlocker | pdf | verified |
| 3 | Protect | pdf-protect | pdf | verified |
| 4 | Merge | pdf-merge | pdf | verified |
| 5 | Split and extract | pdf-split | pdf | verified |
| 6 | Page organiser | pdf-organiser | pdf | verified |
| 7 | Compress PDF | pdf-compress | pdf | verified |
| 8 | PDF to images | pdf-to-images | pdf | verified |
| 9 | Images to PDF | images-to-pdf | pdf | verified |
| 10 | OCR | pdf-ocr | pdf | verified |
| 11 | Annotate and sign | pdf-annotate | pdf | verified |
| 12 | Watermark and numbers | pdf-watermark | pdf | verified |
| 13 | Resizer | image-resizer | images | verified |
| 14 | Cropper | image-cropper | images | verified |
| 15 | Converter | image-converter | images | verified |
| 16 | Compressor | image-compressor | images | verified |
| 17 | Background remover | background-remover | images | verified |
| 18 | Upscaler | image-upscaler | images | verified |
| 19 | Adjust and filters | image-adjust | images | verified |
| 20 | Image watermark | image-watermark | images | verified |
| 21 | Metadata | image-metadata | images | verified |
| 22 | Redact | image-redact | images | verified |
| 23 | Collage maker | collage-maker | images | verified |
| 24 | Icon maker | icon-maker | images | verified |
| 25 | Image to text | image-to-text | images | verified |
| 26 | YouTube downloader | youtube-downloader | downloads | verified |
| 27 | X / Twitter video | x-downloader | downloads | verified |
| 28 | Universal downloader | universal-downloader | downloads | verified |
| 29 | Audio grabber | audio-grabber | downloads | verified |
| 30 | Playlists and extras | playlist-downloader | downloads | verified |
| 31 | Video converter | video-converter | media | verified |
| 32 | Trimmer | video-trimmer | media | verified |
| 33 | Compress to size | video-compress | media | verified |
| 34 | GIF maker | gif-maker | media | verified |
| 35 | Crop, rotate, speed | video-transform | media | verified |
| 36 | Extract or replace audio | video-audio | media | verified |
| 37 | Join clips | video-join | media | verified |
| 38 | Subtitles | video-subtitles | media | verified |
| 39 | Audio converter | audio-converter | media | verified |
| 40 | Volume normaliser | volume-normaliser | media | verified |
| 41 | Screen recorder | screen-recorder | media | verified |
| 42 | Bulk renamer | bulk-renamer | files | verified |
| 43 | Duplicate finder | duplicate-finder | files | verified |
| 44 | Disk map | disk-map | files | verified |
| 45 | Archives | archives | files | verified |
| 46 | Checksums | checksum | files | verified |
| 47 | Folder organiser | folder-organiser | files | verified |
| 48 | File encryption | file-encryption | files | verified |
| 49 | Text compare | text-compare | text | verified |
| 50 | Data formatter | data-formatter | text | verified |
| 51 | Markdown editor | markdown-editor | text | verified |
| 52 | Regex tester | regex-tester | text | verified |
| 53 | Encoder and decoder | encoder | text | verified |
| 54 | Text cleaner | text-cleaner | text | verified |
| 55 | QR codes | qr-codes | text | verified |
| 56 | Password generator | password-generator | text | verified |
| 57 | Time converter | time-converter | text | verified |
| 58 | Colour lab | colour-lab | everyday | verified |
| 59 | Screenshot | screenshot | everyday | verified |
| 60 | Clipboard history | clipboard-history | everyday | verified |
| 61 | Unit converter | unit-converter | everyday | verified |
| 62 | Calculator | calculator | everyday | verified |
| 63 | Scratchpad | scratchpad | everyday | verified |
| 64 | Focus timer | focus-timer | everyday | verified |
