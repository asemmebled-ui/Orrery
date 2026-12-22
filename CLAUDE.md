# Orrery: working notes

Read `PROGRESS.md` first (tool status), then `PLAN.md` (architecture and decisions).

## Commands
- `npm run setup` fetches bundled binaries (pinned and checksummed in `scripts/binaries.json`)
- `npm run dev` runs with hot reload
- `npm run check` runs type check, lint and unit tests
- `npm run test:ui` builds, then runs Playwright against Electron
- `npm run test:live` runs the download tests against real sites (needs internet; not part of `check`)
- `npm run setup:models` fetches the models that the AI tests use into `resources/models`; those tests are skipped without them
- `npm run pack` makes an unpacked app in `dist/`; `npm run dist` makes the installer and portable exe
- `npm run icons` regenerates the app icon

## Adding a tool
1. Make `src/tools/<id>/manifest.ts` exporting `defineManifest({...})`. The folder name must equal `id`.
2. Add `ui.tsx` with a default React component. Use `ToolFrame` and the shared controls in `renderer/components`.
3. If it does file work, add `backend.ts` exporting `defineBackend({ options, run })`; set `lane` in the manifest.
4. For previews and lookups, add `queries` to the backend and call them with `useQuery` in the UI. They skip the job queue.
Nothing else needs editing: chart, list, palette and drop routing read the manifests.

## Rules
- Never write to an input path. Write only through `ctx.output(...)`.
- Launch programs only through `ctx.spawn(name, args[])`. Never build a shell string.
- Throw `UserError(message, hint)` for expected failures: plain English, and say what to try.
- A tool that writes a set of files makes a folder with `ctx.folder(name)` and passes it as `folder` to `ctx.output`.
- A tool that uses a model takes the `ai` lane, lists the model in `shared/models.ts`, and shows `ModelCard` until it is fetched.
- Packages that load native code or worker threads must be in `asarUnpack` (`electron-builder.yml`). Prove it with `npm run test:packaged`.
- Add each file tool to `tests/unit/every-file-tool.test.ts`: originals unchanged, a stop leaves nothing, wrong files explained.
- Video and sound tools read files with `readMedia` and encode with `encodeWith` (`worker/codecs.ts`), and build their screens from `components/Media.tsx`.
- With more than one ffmpeg input, options written after a file belong to the next one. Cut with `openPart`, not `-t`.
- Class names are global. Search `styles/` before inventing one.
- Window tests never show or keep the person's own screen, windows, microphone or cookies. See `tests/ui/recorder.spec.ts`.
- To rename or move a person's files use `worker/moves.ts`. To remove them use `files:trash`. Never `unlink`, `rm` or `rename` them directly.
- A tool that takes folders sets `accepts.folders`. A tool that makes a whole folder uses `ctx.tree`.
- Text tools keep what was typed with `useDraft`, and write files with `makeSaver`.
- `useRoom` measures from the moment its component mounts. Put it in a component that appears together with the element.
- Tests never write to the real clipboard or Recycle Bin.
- Work that can resume goes in `ctx.resumeDir`; everything else temporary goes in `ctx.tempDir`.
- Long loops must check `ctx.signal`. Progress must be real; report `null` when it is unknown.
- Colours, type and spacing come from the tokens in `renderer/styles/tokens.css`. No raw colours in components.
- No emoji as icons. Icons are 24x24 stroke paths in the manifest.
- A tool is `verified` only when section 8 of the spec is met. Record the status honestly in `PROGRESS.md`.
- `shot(r, name)` in window tests also runs the accessibility checks. Call it where real files are on screen. `ORRERY_THEME` and `ORRERY_AUDIT` run it in another theme or only list the findings.
- Words in the accent colour use `--accent-ink`, not `--accent`.
- A tool that sees passwords or private text, or cannot sensibly run twice, sets `history: false`.
- A tool with settings worth keeping gets `<Presets>`. Check what loads with its own schema.
- Commit locally after each group of tools. Never push.
