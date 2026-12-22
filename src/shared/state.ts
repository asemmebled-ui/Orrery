import { z } from 'zod'

export const THEMES = [
  { id: 'observatory', name: 'Observatory', note: 'Ink blue, bone and brass' },
  { id: 'atlas', name: 'Atlas', note: 'Aged paper and ink' },
  { id: 'deep-field', name: 'Deep Field', note: 'Near-black with nebula colours' },
  { id: 'signal', name: 'Signal', note: 'Mission-control phosphor' },
  { id: 'uranohoshi', name: 'Uranohoshi', note: 'Harbour blue, white and mikan' }
] as const
export type ThemeId = (typeof THEMES)[number]['id']
const themeIds = THEMES.map((t) => t.id) as [ThemeId, ...ThemeId[]]

export const SHORTCUTS = {
  palette: { label: 'Open the command palette', keys: 'Ctrl+K' },
  toggleView: { label: 'Switch between chart and list', keys: 'L' },
  home: { label: 'Go home', keys: 'Alt+Home' },
  jobs: { label: 'Show or hide jobs', keys: 'Ctrl+J' },
  settings: { label: 'Open settings', keys: 'Ctrl+,' },
  favourite: { label: 'Favourite the open tool', keys: 'Ctrl+D' },
  run: { label: 'Run the open tool', keys: 'Ctrl+Enter' },
  help: { label: 'Show this cheat sheet', keys: '?' }
} as const
export type ShortcutId = keyof typeof SHORTCUTS
const shortcutIds = Object.keys(SHORTCUTS) as [ShortcutId, ...ShortcutId[]]

const absolutePath = z.string().max(4096).regex(/^(?:[a-zA-Z]:[\\/]|\\\\)/, 'Needs a full path')
const toolId = z.string().regex(/^[a-z0-9-]{1,64}$/)

/** The fields alone. Defaults are added separately, so a partial change never carries defaults for the rest. */
const settingsFields = {
  theme: z.enum(themeIds),
  homeView: z.enum(['chart', 'list']),
  /** Null means Downloads\Orrery. */
  outputDir: absolutePath.nullable(),
  toolOutputDirs: z.record(toolId, absolutePath),
  closeToTray: z.boolean(),
  startWithWindows: z.boolean(),
  hotkey: z.string().max(60),
  captureHotkey: z.string().max(60),
  /** Remember copied text. Off until someone turns it on. */
  clipboardHistory: z.boolean(),
  /** Keep finished jobs, so they can be run again after a restart. */
  jobHistory: z.boolean(),
  clicks: z.boolean(),
  reduceMotion: z.boolean(),
  shortcuts: z.partialRecord(z.enum(shortcutIds), z.string().min(1).max(40))
}

export const settingsPatchSchema = z.strictObject(settingsFields).partial()

export const settingsSchema = z.object({
  theme: settingsFields.theme.default('observatory'),
  homeView: settingsFields.homeView.default('chart'),
  outputDir: settingsFields.outputDir.default(null),
  toolOutputDirs: settingsFields.toolOutputDirs.default({}),
  closeToTray: settingsFields.closeToTray.default(true),
  startWithWindows: settingsFields.startWithWindows.default(false),
  hotkey: settingsFields.hotkey.default('Alt+Shift+O'),
  captureHotkey: settingsFields.captureHotkey.default('Alt+Shift+S'),
  clipboardHistory: settingsFields.clipboardHistory.default(false),
  jobHistory: settingsFields.jobHistory.default(true),
  clicks: settingsFields.clicks.default(false),
  reduceMotion: settingsFields.reduceMotion.default(false),
  shortcuts: settingsFields.shortcuts.default({})
})
export type Settings = z.infer<typeof settingsSchema>

export const presetSchema = z.object({
  id: z.string().max(64),
  name: z.string().trim().min(1).max(60),
  options: z.record(z.string().max(64), z.unknown())
})
export type Preset = z.infer<typeof presetSchema>

export const stateSchema = z.object({
  version: z.literal(1).default(1),
  settings: settingsSchema.default(() => settingsSchema.parse({})),
  usage: z.record(toolId, z.object({ count: z.number().int().nonnegative(), last: z.number() })).default({}),
  favourites: z.array(toolId).default([]),
  presets: z.record(toolId, z.array(presetSchema)).default({}),
  trayNoticeShown: z.boolean().default(false)
})
export type AppState = z.infer<typeof stateSchema>

export const schemas = { absolutePath, toolId }
