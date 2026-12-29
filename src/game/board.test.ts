import { describe, expect, it } from 'vitest'
import {
  getCapturableTokens,
  getGlobalTrackIndex,
  isSafeSquare,
  isValidDice,
  validateAndOrderColors,
} from './board.ts'
import { SAFE_SQUARES } from './constants.ts'
import type { GameState, PlayerColor, TokensTuple } from './types.ts'

function makeState(
  entries: Array<{ color: PlayerColor; tokens: TokensTuple; active?: boolean }>,
): GameState {
  return {
    status: 'playing',
    players: entries.map((e) => ({
      color: e.color,
      tokens: e.tokens,
      active: e.active ?? true,
    })),
    currentTurn: entries[0].color,
    phase: 'awaiting_roll',
    lastDice: null,
    consecutiveSixes: 0,
    winner: null,
    winReason: null,
  }
}

describe('isValidDice', () => {
  it('acceptă doar numere întregi de la 1 la 6', () => {
    for (let d = 1; d <= 6; d += 1) {
      expect(isValidDice(d)).toBe(true)
    }
    expect(isValidDice(0)).toBe(false)
    expect(isValidDice(7)).toBe(false)
    expect(isValidDice(-1)).toBe(false)
    expect(isValidDice(3.5)).toBe(false)
    expect(isValidDice(Number.NaN)).toBe(false)
  })
})

describe('getGlobalTrackIndex', () => {
  it('calculează corect indexul global pentru toate cele 4 culori și wrap-around la 52', () => {
    expect(getGlobalTrackIndex('red', 0)).toBe(0)
    expect(getGlobalTrackIndex('red', 50)).toBe(50)

    expect(getGlobalTrackIndex('green', 0)).toBe(13)
    expect(getGlobalTrackIndex('green', 39)).toBe(0)
    expect(getGlobalTrackIndex('green', 50)).toBe(11)

    expect(getGlobalTrackIndex('yellow', 0)).toBe(26)
    expect(getGlobalTrackIndex('yellow', 26)).toBe(0)
    expect(getGlobalTrackIndex('yellow', 50)).toBe(24)

    expect(getGlobalTrackIndex('blue', 0)).toBe(39)
    expect(getGlobalTrackIndex('blue', 13)).toBe(0)
    expect(getGlobalTrackIndex('blue', 50)).toBe(37)
  })

  it('returnează null pentru bază (-1), culoar (51..55), acasă (56) și valori invalide', () => {
    expect(getGlobalTrackIndex('red', -1)).toBeNull()
    expect(getGlobalTrackIndex('red', -2)).toBeNull()
    for (let p = 51; p <= 56; p += 1) {
      expect(getGlobalTrackIndex('red', p)).toBeNull()
      expect(getGlobalTrackIndex('green', p)).toBeNull()
      expect(getGlobalTrackIndex('yellow', p)).toBeNull()
      expect(getGlobalTrackIndex('blue', p)).toBeNull()
    }
    expect(getGlobalTrackIndex('red', 57)).toBeNull()
    expect(getGlobalTrackIndex('red', 1.5)).toBeNull()
  })
})

describe('isSafeSquare', () => {
  it('recunoaște exact cele 8 căsuțe sigure din reguli', () => {
    const expected = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47])
    expect(SAFE_SQUARES).toEqual([0, 8, 13, 21, 26, 34, 39, 47])

    for (let i = 0; i < 52; i += 1) {
      expect(isSafeSquare(i)).toBe(expected.has(i))
    }
  })
})

describe('validateAndOrderColors', () => {
  it('acceptă în 2 jucători doar perechi pe diagonală și le ordonează orar', () => {
    expect(validateAndOrderColors(['red', 'yellow'])).toEqual(['red', 'yellow'])
    expect(validateAndOrderColors(['yellow', 'red'])).toEqual(['red', 'yellow'])
    expect(validateAndOrderColors(['green', 'blue'])).toEqual(['green', 'blue'])
    expect(validateAndOrderColors(['blue', 'green'])).toEqual(['green', 'blue'])
  })

  it('respinge în 2 jucători perechi adiacente', () => {
    expect(() => validateAndOrderColors(['red', 'green'])).toThrow()
    expect(() => validateAndOrderColors(['green', 'yellow'])).toThrow()
    expect(() => validateAndOrderColors(['yellow', 'blue'])).toThrow()
    expect(() => validateAndOrderColors(['blue', 'red'])).toThrow()
  })

  it('ordonează 3 și 4 jucători în sens orar', () => {
    expect(validateAndOrderColors(['blue', 'red', 'yellow'])).toEqual([
      'red',
      'yellow',
      'blue',
    ])
    expect(validateAndOrderColors(['yellow', 'blue', 'green', 'red'])).toEqual([
      'red',
      'green',
      'yellow',
      'blue',
    ])
  })

  it('respinge număr invalid de jucători și culori duplicate', () => {
    expect(() => validateAndOrderColors([])).toThrow()
    expect(() => validateAndOrderColors(['red'])).toThrow()
    expect(() => validateAndOrderColors(['red', 'red'])).toThrow()
    expect(() =>
      validateAndOrderColors(['red', 'green', 'yellow', 'blue', 'red']),
    ).toThrow()
  })
})

describe('getCapturableTokens', () => {
  it('nu capturează niciodată pe niciuna dintre cele 8 căsuțe sigure', () => {
    for (const safeIndex of SAFE_SQUARES) {
      const greenProgress = (safeIndex - 13 + 52) % 52
      const state = makeState([
        { color: 'red', tokens: [0, -1, -1, -1] },
        { color: 'green', tokens: [greenProgress, -1, -1, -1] },
      ])
      expect(getCapturableTokens(state, 'red', safeIndex)).toEqual([])
    }
  })

  it('capturează un singur pion advers pe o căsuță nesigură', () => {
    // red global 5 -> green progress = (5 - 13 + 52) % 52 = 44
    const state = makeState([
      { color: 'red', tokens: [2, -1, -1, -1] },
      { color: 'green', tokens: [44, -1, -1, -1] },
    ])
    expect(getCapturableTokens(state, 'red', 5)).toEqual([
      { color: 'green', tokenIndex: 0, fromProgress: 44, globalIndex: 5 },
    ])
  })

  it('nu capturează doi sau mai mulți pioni de aceeași culoare adversă', () => {
    const state = makeState([
      { color: 'red', tokens: [2, -1, -1, -1] },
      { color: 'green', tokens: [44, 44, -1, -1] },
    ])
    expect(getCapturableTokens(state, 'red', 5)).toEqual([])
  })

  it('gestionează coexistența multi-jucător: capturează doar culorile cu exact un pion', () => {
    // global 5: green = 44 (x2, safe), yellow = (5 - 26 + 52) % 52 = 31 (x1, capturable), blue = (5 - 39 + 52) % 52 = 18 (x1, capturable)
    const state = makeState([
      { color: 'red', tokens: [2, -1, -1, -1] },
      { color: 'green', tokens: [44, 44, -1, -1] },
      { color: 'yellow', tokens: [31, -1, -1, -1] },
      { color: 'blue', tokens: [-1, 18, -1, -1] },
    ])
    expect(getCapturableTokens(state, 'red', 5)).toEqual([
      { color: 'yellow', tokenIndex: 0, fromProgress: 31, globalIndex: 5 },
      { color: 'blue', tokenIndex: 1, fromProgress: 18, globalIndex: 5 },
    ])
  })

  it('ignoră jucătorii inactivi și propriii pioni', () => {
    const state = makeState([
      { color: 'red', tokens: [5, -1, -1, -1] },
      { color: 'green', tokens: [44, -1, -1, -1], active: false },
    ])
    expect(getCapturableTokens(state, 'red', 5)).toEqual([])
  })
})
