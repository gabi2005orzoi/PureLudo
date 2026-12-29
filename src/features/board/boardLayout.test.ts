import { describe, expect, it } from 'vitest'
import { SAFE_SQUARES, START_INDEX } from '../../game/index.ts'
import {
  BASE_SLOT_POSITIONS,
  BOARD_VIEWBOX_SIZE,
  HOME_SLOT_POSITIONS,
  HOME_STRETCH_COORDS,
  TRACK_COORDS,
  getStackOffset,
  getTokenBasePoint,
} from './boardLayout.ts'

function manhattan(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])
}

function chebyshev(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))
}

describe('boardLayout', () => {
  it('are 52 de căsuțe unice, în grila 15×15 și conectate în sens orar', () => {
    expect(TRACK_COORDS).toHaveLength(52)

    const keys = new Set<string>()
    for (let i = 0; i < 52; i += 1) {
      const curr = TRACK_COORDS[i]
      expect(curr[0]).toBeGreaterThanOrEqual(0)
      expect(curr[0]).toBeLessThanOrEqual(14)
      expect(curr[1]).toBeGreaterThanOrEqual(0)
      expect(curr[1]).toBeLessThanOrEqual(14)

      const key = `${curr[0]},${curr[1]}`
      expect(keys.has(key)).toBe(false)
      keys.add(key)

      const next = TRACK_COORDS[(i + 1) % 52]
      expect(chebyshev(curr, next)).toBe(1)
    }

    // Wrap-around 51 -> 0 is directly adjacent.
    expect(manhattan(TRACK_COORDS[51], TRACK_COORDS[0])).toBe(1)
  })

  it('plasează cele 8 căsuțe sigure pe poziții distincte și simetrice', () => {
    const safeKeys = new Set(
      SAFE_SQUARES.map((idx) => {
        const [r, c] = TRACK_COORDS[idx]
        return `${r},${c}`
      }),
    )
    expect(safeKeys.size).toBe(8)

    expect(TRACK_COORDS[START_INDEX.red]).toEqual([6, 1])
    expect(TRACK_COORDS[START_INDEX.green]).toEqual([1, 8])
    expect(TRACK_COORDS[START_INDEX.yellow]).toEqual([8, 13])
    expect(TRACK_COORDS[START_INDEX.blue]).toEqual([13, 6])
  })

  it('conectează progresul 50 -> 51 -> ... -> 55 spre centrul tablei pentru fiecare culoare', () => {
    const colors = ['red', 'green', 'yellow', 'blue'] as const
    for (const color of colors) {
      const lastCommonIndex = (START_INDEX[color] + 50) % 52
      const stretch = HOME_STRETCH_COORDS[color]
      expect(stretch).toHaveLength(5)
      expect(manhattan(TRACK_COORDS[lastCommonIndex], stretch[0])).toBe(1)

      for (let i = 0; i < stretch.length - 1; i += 1) {
        expect(manhattan(stretch[i], stretch[i + 1])).toBe(1)
      }

      // stretch[4] sits right next to the 3x3 central home diamond (center [7,7] is 2 cells away).
      expect(manhattan(stretch[4], [7, 7])).toBe(2)
    }
  })

  it('păstrează sloturile din bază și acasă în interiorul tablei', () => {
    const colors = ['red', 'green', 'yellow', 'blue'] as const
    for (const color of colors) {
      for (const slot of [...BASE_SLOT_POSITIONS[color], ...HOME_SLOT_POSITIONS[color]]) {
        expect(slot.x).toBeGreaterThan(0)
        expect(slot.x).toBeLessThan(BOARD_VIEWBOX_SIZE)
        expect(slot.y).toBeGreaterThan(0)
        expect(slot.y).toBeLessThan(BOARD_VIEWBOX_SIZE)
      }
    }
  })

  it('grupează pionii după căsuță globală și calculează offset-uri distincte la suprapunere', () => {
    const redAt13 = getTokenBasePoint('red', 0, 13)
    const greenAt0 = getTokenBasePoint('green', 1, 0)
    expect(redAt13.groupKey).toBe('track-13')
    expect(greenAt0.groupKey).toBe('track-13')
    expect(redAt13.x).toBe(greenAt0.x)
    expect(redAt13.y).toBe(greenAt0.y)

    expect(getStackOffset(0, 1)).toEqual({ dx: 0, dy: 0, scale: 1 })
    const pair0 = getStackOffset(0, 2)
    const pair1 = getStackOffset(1, 2)
    expect(pair0.dx).not.toBe(pair1.dx)
    expect(pair0.scale).toBeLessThan(1)
  })
})
