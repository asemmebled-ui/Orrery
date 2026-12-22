export type CategoryId = 'pdf' | 'images' | 'downloads' | 'media' | 'files' | 'text' | 'everyday'

export type LabelSide = 'l' | 'r' | 't' | 'b'
export type FigurePoint = readonly [x: number, y: number, label: LabelSide]

export interface Category {
  id: CategoryId
  name: string
  /** The constellation's own name, atlas style. */
  figureName: string
  /** Centre on a 1280 x 640 chart. */
  at: readonly [number, number]
  /** Where the category title sits, relative to the centre. */
  caption: readonly [number, number]
  points: readonly FigurePoint[]
  lines: readonly (readonly [number, number])[]
}

export const CATEGORIES: readonly Category[] = [
  {
    id: 'pdf', name: 'PDF', figureName: 'Folium, the leaf', at: [225, 165], caption: [0, 142],
    points: [[-60, -100, 'l'], [22, -106, 'r'], [68, -58, 'r'], [28, -60, 'l'], [76, -2, 'r'], [70, 50, 'r'], [62, 100, 'r'], [0, 106, 'l'], [-66, 88, 'l'], [-58, 36, 'l'], [-66, -32, 'l'], [2, 4, 'b']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 1], [2, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 0], [10, 11], [11, 5]]
  },
  {
    id: 'images', name: 'Images', figureName: 'Lucida, the lens', at: [1016, 150], caption: [0, 138],
    points: [[-90, -40, 'l'], [-38, -86, 'l'], [30, -92, 'r'], [86, -52, 'r'], [112, 4, 'r'], [82, 56, 'r'], [26, 90, 'r'], [-40, 86, 'l'], [-92, 48, 'l'], [-116, 2, 'l'], [-24, -30, 'r'], [22, 12, 'r'], [-26, 38, 'r']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0], [10, 11], [11, 12], [12, 10], [0, 10], [8, 12]]
  },
  {
    id: 'downloads', name: 'Downloads', figureName: 'Cataracta, the falls', at: [640, 82], caption: [-158, -30],
    points: [[0, -54, 'r'], [3, -14, 'r'], [-72, 14, 'l'], [70, 12, 'r'], [0, 54, 'r']],
    lines: [[0, 1], [1, 4], [2, 4], [3, 4]]
  },
  {
    id: 'media', name: 'Video and audio', figureName: 'Kinema, the camera', at: [1038, 462], caption: [0, 128],
    points: [[-88, 0, 'l'], [48, -8, 'r'], [106, 14, 'r'], [108, 62, 'r'], [50, 46, 'l'], [46, 84, 'r'], [-82, 82, 'l'], [-70, -54, 'l'], [-26, -88, 'l'], [36, -74, 'r'], [-16, 24, 't']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [1, 4], [0, 7], [7, 8], [8, 1], [1, 9], [9, 8], [0, 10], [10, 4]]
  },
  {
    id: 'files', name: 'Files', figureName: 'Arca, the chest', at: [470, 528], caption: [0, 70],
    points: [[-60, -26, 'l'], [-38, -56, 'l'], [40, -58, 'r'], [62, -26, 'r'], [58, 34, 'r'], [-58, 36, 'l'], [0, -18, 'b']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [6, 3]]
  },
  {
    id: 'text', name: 'Text and code', figureName: 'Stilus, the pen', at: [215, 480], caption: [-86, -64],
    points: [[-92, 96, 'r'], [-60, 50, 'l'], [-26, 42, 'r'], [-36, 0, 'l'], [22, 6, 'r'], [0, -46, 'l'], [66, -32, 'r'], [50, -80, 'l'], [104, -92, 'r']],
    lines: [[0, 1], [0, 2], [1, 2], [1, 3], [3, 5], [5, 7], [7, 8], [8, 6], [6, 4], [4, 2], [3, 4], [5, 6]]
  },
  {
    id: 'everyday', name: 'Everyday', figureName: 'Horologium, the clock', at: [805, 520], caption: [0, 82],
    points: [[0, -58, 'r'], [54, -30, 'r'], [54, 28, 'r'], [2, 56, 'r'], [-52, 28, 'l'], [-54, -30, 'l'], [0, 0, 'b']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [6, 0], [6, 1]]
  }
]

export const categoryById = (id: CategoryId): Category => CATEGORIES.find((c) => c.id === id)!

/** The place for the nth tool. Tools beyond the drawn figure get the first clear spot around it, so tool 65 needs no edit here. */
export function starPoint(category: Category, index: number): FigurePoint {
  const taken: FigurePoint[] = [...category.points]
  for (let step = 0; taken.length <= index && step < 400; step++) {
    const angle = -Math.PI / 2 + (step + 0.5) * 2.39996
    const reach = 1 + Math.floor(step / 40) * 0.12
    const x = Math.round(Math.cos(angle) * 122 * reach)
    const y = Math.round(Math.sin(angle) * 104 * reach)
    if (taken.every((p) => Math.hypot(p[0] - x, p[1] - y) > 30)) taken.push([x, y, x < 0 ? 'l' : 'r'])
  }
  return taken[index] ?? [0, 0, 'r']
}
