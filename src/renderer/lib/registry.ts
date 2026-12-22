import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { CATEGORIES, starPoint, type Category, type FigurePoint } from '../../shared/categories'
import { takes, type ToolManifest } from '../../shared/manifest'

const manifestFiles = import.meta.glob<{ default: ToolManifest }>('../../tools/*/manifest.ts', { eager: true })
const uiFiles = import.meta.glob<{ default: ComponentType }>('../../tools/*/ui.tsx')

export const tools: ToolManifest[] = Object.values(manifestFiles).map((m) => m.default).sort((a, b) => a.number - b.number)

const screens = new Map<string, LazyExoticComponent<ComponentType>>()
for (const [path, load] of Object.entries(uiFiles)) screens.set(path.split('/').at(-2)!, lazy(load))

export const isBuilt = (id: string): boolean => screens.has(id)
export const screenFor = (id: string): LazyExoticComponent<ComponentType> | undefined => screens.get(id)
export const toolById = (id: string): ToolManifest | undefined => tools.find((t) => t.id === id)
export const builtTools = tools.filter((t) => isBuilt(t.id))

export interface Placed { tool: ToolManifest; category: Category; point: FigurePoint }
export const placedTools: Placed[] = CATEGORIES.flatMap((category) =>
  tools.filter((t) => t.category === category.id).map((tool, i) => ({ tool, category, point: starPoint(category, i) })))

/** Built tools that can take at least one of these files. */
export const toolsFor = (files: readonly { name: string; kind: string }[]): ToolManifest[] => builtTools.filter((t) => files.some((f) => takes(t, f)))
