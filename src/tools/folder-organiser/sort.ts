import { z } from 'zod'
export const sortOptions = z.object({ by: z.enum(['kind', 'month', 'year', 'ext']) })
export type SortBy = z.infer<typeof sortOptions>['by']
export interface Loose { name: string; size: number; at: number }
export interface Placed extends Loose { folder: string }

const KINDS: [string, string][] = [
  ['Pictures', 'jpg jpeg png gif webp avif bmp tif tiff heic heif svg ico raw cr2 cr3 nef arw dng psd ai'], ['Videos', 'mp4 mkv mov avi webm wmv flv m4v mpg mpeg ts m2ts 3gp'],
  ['Music', 'mp3 wav flac m4a aac ogg opus wma aiff mid'], ['Documents', 'pdf doc docx odt rtf txt md xls xlsx ods csv ppt pptx odp epub mobi pages numbers key tex'],
  ['Archives', 'zip 7z rar tar gz bz2 xz iso cab tgz zst'], ['Programs', 'exe msi msix appx bat cmd ps1 jar apk'], ['Fonts', 'ttf otf woff woff2'],
  ['Code', 'js ts tsx jsx json html css scss py java c h cpp hpp cs go rs rb php sh sql xml yaml yml toml ipynb lua swift kt'], ['3D and design', 'stl obj 3mf step stp blend fbx gltf glb dwg dxf fig sketch']
]
const kindOf = new Map(KINDS.flatMap(([folder, list]) => list.split(' ').map((e) => [e, folder] as const)))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const extOf = (name: string): string => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : '' }

/** Files that something else is still using, or that belong to the folder itself. */
export const leaveAlone = (name: string): boolean => /^(desktop\.ini|thumbs\.db|\.ds_store)$/i.test(name) || /^[.~]/.test(name) || /\.(crdownload|part|partial|download|opdownload|tmp|lnk|url)$/i.test(name)

export function folderFor(f: Loose, by: SortBy): string {
  const ext = extOf(f.name)
  if (by === 'ext') return ext && /^[a-z0-9]{1,12}$/.test(ext) ? ext.toUpperCase() : 'Other'
  if (by === 'kind') return kindOf.get(ext) ?? 'Other'
  const d = new Date(f.at)
  const year = String(d.getFullYear())
  return by === 'year' ? year : `${year}\\${String(d.getMonth() + 1).padStart(2, '0')} ${MONTHS[d.getMonth()]}`
}
/** A free name in a folder: "photo.jpg", then "photo (2).jpg". */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  const i = name.lastIndexOf('.')
  const [stem, ext] = i > 0 ? [name.slice(0, i), name.slice(i)] : [name, '']
  for (let n = 1; ; n++) { const t = n === 1 ? name : `${stem} (${n})${ext}`; if (!taken.has(t.toLowerCase())) return t }
}
