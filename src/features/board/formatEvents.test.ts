import { describe, expect, it } from 'vitest'
import { createGameState } from '../../game/index.ts'
import { formatLatestEventMessage } from './formatEvents.ts'

describe('formatLatestEventMessage', () => {
  it('folosește etichetele de culoare implicit în modul local', () => {
    const state = createGameState(['red', 'yellow'], 'red')
    expect(formatLatestEventMessage([], state)).toContain('Roșu')
  })

  it('folosește poreclele jucătorilor în modul online', () => {
    const state = createGameState(['red', 'yellow'], 'red')
    const names = { red: 'Ana', yellow: 'Bogdan' }

    expect(formatLatestEventMessage([], state, names)).toContain('Ana')

    expect(
      formatLatestEventMessage(
        [
          {
            type: 'token_captured',
            byColor: 'red',
            capturedColor: 'yellow',
            capturedTokenIndex: 0,
            globalIndex: 5,
          },
        ],
        state,
        names,
      ),
    ).toBe('Ana a capturat pionul Bogdan! Mai aruncă o dată.')

    expect(
      formatLatestEventMessage(
        [{ type: 'player_left', color: 'yellow' }],
        state,
        names,
      ),
    ).toBe('Bogdan a părăsit meciul.')

    expect(
      formatLatestEventMessage(
        [
          {
            type: 'match_finished',
            winner: 'red',
            reason: 'last_player_standing',
          },
        ],
        state,
        names,
      ),
    ).toBe('Ana a câștigat (ultimul jucător rămas)!')
  })
})
