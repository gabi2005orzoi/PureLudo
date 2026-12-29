import { BASE_PROGRESS, HOME_PROGRESS, getGlobalTrackIndex } from '../../game/index.ts'
import type { PlayerColor, TokenIndex } from '../../game/index.ts'

export const GRID_SIZE = 15
export const CELL_SIZE = 40
export const BOARD_VIEWBOX_SIZE = GRID_SIZE * CELL_SIZE // 600

export type Point = {
  x: number
  y: number
}

export type ColorMeta = {
  label: string
  fill: string
  fillLight: string
  fillSoft: string
  stroke: string
  textClass: string
  bgClass: string
  ringClass: string
  badgeClass: string
}

export const COLOR_META: Record<PlayerColor, ColorMeta> = {
  red: {
    label: 'Roșu',
    fill: '#dc2626',
    fillLight: '#fca5a5',
    fillSoft: '#fee2e2',
    stroke: '#7f1d1d',
    textClass: 'text-red-400',
    bgClass: 'bg-red-600',
    ringClass: 'ring-red-500/70',
    badgeClass: 'border-red-500/40 bg-red-500/15 text-red-200',
  },
  green: {
    label: 'Verde',
    fill: '#16a34a',
    fillLight: '#86efac',
    fillSoft: '#dcfce7',
    stroke: '#14532d',
    textClass: 'text-emerald-400',
    bgClass: 'bg-emerald-600',
    ringClass: 'ring-emerald-500/70',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  },
  yellow: {
    label: 'Galben',
    fill: '#ca8a04',
    fillLight: '#fde047',
    fillSoft: '#fef9c3',
    stroke: '#713f12',
    textClass: 'text-amber-300',
    bgClass: 'bg-amber-500',
    ringClass: 'ring-amber-400/70',
    badgeClass: 'border-amber-400/40 bg-amber-400/15 text-amber-100',
  },
  blue: {
    label: 'Albastru',
    fill: '#2563eb',
    fillLight: '#93c5fd',
    fillSoft: '#dbeafe',
    stroke: '#1e3a8a',
    textClass: 'text-blue-400',
    bgClass: 'bg-blue-600',
    ringClass: 'ring-blue-500/70',
    badgeClass: 'border-blue-500/40 bg-blue-500/15 text-blue-200',
  },
}

// 52 clockwise coordinates [row, col] on the 15x15 Ludo grid.
export const TRACK_COORDS: readonly (readonly [number, number])[] = [
  // 0..4 (Red start at 0 = [6,1])
  [6, 1],
  [6, 2],
  [6, 3],
  [6, 4],
  [6, 5],
  // 5..10 (Safe star at 8 = [2,6])
  [5, 6],
  [4, 6],
  [3, 6],
  [2, 6],
  [1, 6],
  [0, 6],
  // 11..12
  [0, 7],
  [0, 8],
  // 13..17 (Green start at 13 = [1,8])
  [1, 8],
  [2, 8],
  [3, 8],
  [4, 8],
  [5, 8],
  // 18..23 (Safe star at 21 = [6,12])
  [6, 9],
  [6, 10],
  [6, 11],
  [6, 12],
  [6, 13],
  [6, 14],
  // 24..25
  [7, 14],
  [8, 14],
  // 26..30 (Yellow start at 26 = [8,13])
  [8, 13],
  [8, 12],
  [8, 11],
  [8, 10],
  [8, 9],
  // 31..36 (Safe star at 34 = [12,8])
  [9, 8],
  [10, 8],
  [11, 8],
  [12, 8],
  [13, 8],
  [14, 8],
  // 37..38
  [14, 7],
  [14, 6],
  // 39..43 (Blue start at 39 = [13,6])
  [13, 6],
  [12, 6],
  [11, 6],
  [10, 6],
  [9, 6],
  // 44..49 (Safe star at 47 = [8,2])
  [8, 5],
  [8, 4],
  [8, 3],
  [8, 2],
  [8, 1],
  [8, 0],
  // 50..51
  [7, 0],
  [6, 0],
]

// 5 home-stretch cells per color (progress 51..55).
export const HOME_STRETCH_COORDS: Record<
  PlayerColor,
  readonly (readonly [number, number])[]
> = {
  red: [
    [7, 1],
    [7, 2],
    [7, 3],
    [7, 4],
    [7, 5],
  ],
  green: [
    [1, 7],
    [2, 7],
    [3, 7],
    [4, 7],
    [5, 7],
  ],
  yellow: [
    [7, 13],
    [7, 12],
    [7, 11],
    [7, 10],
    [7, 9],
  ],
  blue: [
    [13, 7],
    [12, 7],
    [11, 7],
    [10, 7],
    [9, 7],
  ],
}

// Corner base bounding grid positions (row, col) of size 6x6.
export const BASE_ORIGINS: Record<PlayerColor, { row: number; col: number }> = {
  red: { row: 0, col: 0 },
  green: { row: 0, col: 9 },
  yellow: { row: 9, col: 9 },
  blue: { row: 9, col: 0 },
}

export function cellCenter(row: number, col: number): Point {
  return {
    x: col * CELL_SIZE + CELL_SIZE / 2,
    y: row * CELL_SIZE + CELL_SIZE / 2,
  }
}

function buildBaseSlots(originRow: number, originCol: number): readonly [Point, Point, Point, Point] {
  const x0 = originCol * CELL_SIZE
  const y0 = originRow * CELL_SIZE
  const a = 90
  const b = 150
  return [
    { x: x0 + a, y: y0 + a },
    { x: x0 + b, y: y0 + a },
    { x: x0 + a, y: y0 + b },
    { x: x0 + b, y: y0 + b },
  ]
}

export const BASE_SLOT_POSITIONS: Record<
  PlayerColor,
  readonly [Point, Point, Point, Point]
> = {
  red: buildBaseSlots(BASE_ORIGINS.red.row, BASE_ORIGINS.red.col),
  green: buildBaseSlots(BASE_ORIGINS.green.row, BASE_ORIGINS.green.col),
  yellow: buildBaseSlots(BASE_ORIGINS.yellow.row, BASE_ORIGINS.yellow.col),
  blue: buildBaseSlots(BASE_ORIGINS.blue.row, BASE_ORIGINS.blue.col),
}

export const HOME_SLOT_POSITIONS: Record<
  PlayerColor,
  readonly [Point, Point, Point, Point]
> = {
  red: [
    { x: 256, y: 274 },
    { x: 256, y: 300 },
    { x: 256, y: 326 },
    { x: 277, y: 300 },
  ],
  green: [
    { x: 274, y: 256 },
    { x: 300, y: 256 },
    { x: 326, y: 256 },
    { x: 300, y: 277 },
  ],
  yellow: [
    { x: 344, y: 274 },
    { x: 344, y: 300 },
    { x: 344, y: 326 },
    { x: 323, y: 300 },
  ],
  blue: [
    { x: 274, y: 344 },
    { x: 300, y: 344 },
    { x: 326, y: 344 },
    { x: 300, y: 323 },
  ],
}

export type TokenBasePoint = Point & {
  groupKey: string
}

export function getTokenBasePoint(
  color: PlayerColor,
  tokenIndex: TokenIndex,
  progress: number,
): TokenBasePoint {
  if (progress === BASE_PROGRESS) {
    const slot = BASE_SLOT_POSITIONS[color][tokenIndex]
    return { x: slot.x, y: slot.y, groupKey: `base-${color}-${tokenIndex}` }
  }

  if (progress === HOME_PROGRESS) {
    const slot = HOME_SLOT_POSITIONS[color][tokenIndex]
    return { x: slot.x, y: slot.y, groupKey: `home-${color}-${tokenIndex}` }
  }

  const globalIndex = getGlobalTrackIndex(color, progress)
  if (globalIndex !== null) {
    const [row, col] = TRACK_COORDS[globalIndex]
    const center = cellCenter(row, col)
    return { x: center.x, y: center.y, groupKey: `track-${globalIndex}` }
  }

  // Home stretch (51..55)
  const stretchIdx = progress - 51
  const coord = HOME_STRETCH_COORDS[color][stretchIdx]
  if (coord) {
    const center = cellCenter(coord[0], coord[1])
    return {
      x: center.x,
      y: center.y,
      groupKey: `stretch-${color}-${progress}`,
    }
  }

  const fallback = BASE_SLOT_POSITIONS[color][tokenIndex]
  return { x: fallback.x, y: fallback.y, groupKey: `base-${color}-${tokenIndex}` }
}

export type StackOffset = {
  dx: number
  dy: number
  scale: number
}

export function getStackOffset(
  indexInGroup: number,
  groupSize: number,
): StackOffset {
  if (groupSize <= 1) {
    return { dx: 0, dy: 0, scale: 1 }
  }
  if (groupSize === 2) {
    return {
      dx: indexInGroup === 0 ? -8 : 8,
      dy: indexInGroup === 0 ? -4 : 4,
      scale: 0.78,
    }
  }
  if (groupSize === 3) {
    const offsets: readonly [number, number][] = [
      [-9, -6],
      [9, -6],
      [0, 8],
    ]
    const [dx, dy] = offsets[indexInGroup % 3]
    return { dx, dy, scale: 0.68 }
  }
  if (groupSize === 4) {
    const offsets: readonly [number, number][] = [
      [-9, -8],
      [9, -8],
      [-9, 8],
      [9, 8],
    ]
    const [dx, dy] = offsets[indexInGroup % 4]
    return { dx, dy, scale: 0.62 }
  }
  // 5+ tokens sharing a square (e.g. safe square coexistence)
  const angle = (2 * Math.PI * indexInGroup) / groupSize - Math.PI / 2
  return {
    dx: Math.cos(angle) * 11,
    dy: Math.sin(angle) * 11,
    scale: 0.54,
  }
}

export const START_ARROW_ROTATION: Record<PlayerColor, number> = {
  red: 0,
  green: 90,
  yellow: 180,
  blue: 270,
}
