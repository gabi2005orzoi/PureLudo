import { describe, expect, it } from 'vitest'
import { SAFE_SQUARES } from './constants.ts'
import {
  applyTimeout,
  chooseTimeoutToken,
  createGameState,
  getLegalMoves,
  isSingleLogicalMove,
  leaveMatch,
  moveToken,
  rollDice,
} from './engine.ts'
import type { GameState, PlayerColor, TokensTuple } from './types.ts'

function customState(
  entries: Array<{ color: PlayerColor; tokens: TokensTuple; active?: boolean }>,
  overrides: Partial<Omit<GameState, 'players'>> = {},
): GameState {
  return {
    status: 'playing',
    players: entries.map((e) => ({
      color: e.color,
      tokens: [...e.tokens] as TokensTuple,
      active: e.active ?? true,
    })),
    currentTurn: overrides.currentTurn ?? entries[0].color,
    phase: overrides.phase ?? 'awaiting_roll',
    lastDice: overrides.lastDice ?? null,
    consecutiveSixes: overrides.consecutiveSixes ?? 0,
    winner: overrides.winner ?? null,
    winReason: overrides.winReason ?? null,
  }
}

describe('creare meci și validări de bază', () => {
  it('inițializează jucătorii ordonați orar cu toți pionii în bază (-1)', () => {
    const state = createGameState(['yellow', 'red'], 'yellow')
    expect(state.status).toBe('playing')
    expect(state.players.map((p) => p.color)).toEqual(['red', 'yellow'])
    expect(state.players[0].tokens).toEqual([-1, -1, -1, -1])
    expect(state.players[1].tokens).toEqual([-1, -1, -1, -1])
    expect(state.currentTurn).toBe('yellow')
    expect(state.phase).toBe('awaiting_roll')
    expect(state.consecutiveSixes).toBe(0)
  })

  it('respinge primul jucător care nu participă în meci', () => {
    expect(() => createGameState(['red', 'yellow'], 'green')).toThrow()
  })

  it('nu mută starea de intrare (imutabilitate)', () => {
    const state = createGameState(['red', 'yellow'], 'red')
    const snapshot = structuredClone(state)
    const after = rollDice(state, 6)
    expect(state).toEqual(snapshot)
    expect(after.state.players[0].tokens[0]).toBe(0)
  })

  it('respinge zar invalid și acțiuni în fază greșită', () => {
    const state = createGameState(['red', 'yellow'], 'red')
    expect(() => rollDice(state, 0)).toThrow()
    expect(() => rollDice(state, 7)).toThrow()
    expect(() => rollDice(state, 2.5)).toThrow()
    expect(() => moveToken(state, 0)).toThrow()

    const awaitingMove = customState(
      [
        { color: 'red', tokens: [0, 5, -1, -1] },
        { color: 'yellow', tokens: [-1, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 3 },
    )
    expect(() => rollDice(awaitingMove, 4)).toThrow()
    expect(() => moveToken(awaitingMove, 2)).toThrow()
  })
})

describe('ieșire din bază, auto-mutare și echivalență', () => {
  it('permite ieșirea din bază numai cu 6; la 1..5 trece rândul automat', () => {
    const start = createGameState(['red', 'yellow'], 'red')
    for (let d = 1; d <= 5; d += 1) {
      const res = rollDice(start, d)
      expect(res.state.currentTurn).toBe('yellow')
      expect(res.state.phase).toBe('awaiting_roll')
      expect(res.events.some((e) => e.type === 'no_moves')).toBe(true)
    }
  })

  it('mută automat când toți pionii mutabili sunt în bază la 6 (echivalenți)', () => {
    const start = createGameState(['red', 'yellow'], 'red')
    const res = rollDice(start, 6)
    expect(res.state.players[0].tokens).toEqual([0, -1, -1, -1])
    expect(res.state.currentTurn).toBe('red')
    expect(res.state.phase).toBe('awaiting_roll')
    expect(res.state.consecutiveSixes).toBe(1)
    expect(res.events).toContainEqual({
      type: 'token_moved',
      color: 'red',
      tokenIndex: 0,
      from: -1,
      to: 0,
      dice: 6,
      auto: true,
    })
  })

  it('consideră echivalenți pionii proprii cu același progres și mută automat', () => {
    const state = customState([
      { color: 'red', tokens: [12, 12, -1, -1] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const legal = getLegalMoves(state, 4)
    expect(legal).toHaveLength(2)
    expect(isSingleLogicalMove(legal)).toBe(true)

    const res = rollDice(state, 4)
    expect(res.state.players[0].tokens).toEqual([16, 12, -1, -1])
    expect(res.state.currentTurn).toBe('yellow')
    expect(res.state.phase).toBe('awaiting_roll')
  })

  it('cere alegere manuală când pionii mutabili au progrese diferite', () => {
    const state = customState([
      { color: 'red', tokens: [12, -1, -1, -1] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const res = rollDice(state, 6)
    expect(res.state.phase).toBe('awaiting_move')
    expect(res.state.currentTurn).toBe('red')
    expect(res.state.players[0].tokens).toEqual([12, -1, -1, -1])

    const afterChoice = moveToken(res.state, 1)
    expect(afterChoice.state.players[0].tokens).toEqual([12, 0, -1, -1])
    expect(afterChoice.state.currentTurn).toBe('red')
    expect(afterChoice.state.phase).toBe('awaiting_roll')
  })
})

describe('culoar propriu și ajungere acasă exactă', () => {
  it('intră în culoarul propriu la progres 51 și ajunge acasă doar cu număr exact', () => {
    const state = customState([
      { color: 'red', tokens: [50, -1, -1, -1] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const enter = rollDice(state, 1)
    expect(enter.state.players[0].tokens[0]).toBe(51)

    const nearHome = customState([
      { color: 'red', tokens: [54, -1, -1, -1] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const overshoot = rollDice(nearHome, 3)
    expect(overshoot.state.players[0].tokens[0]).toBe(54)
    expect(overshoot.state.currentTurn).toBe('yellow')

    const exact = rollDice(nearHome, 2)
    expect(exact.state.players[0].tokens[0]).toBe(56)
    // Reaching home grants a bonus roll.
    expect(exact.state.currentTurn).toBe('red')
    expect(exact.state.phase).toBe('awaiting_roll')
  })
})

describe('aruncări bonus și regula celor trei de 6 consecutivi', () => {
  it('nu cumulează bonusuri: 6 + capturare oferă o singură aruncare extra', () => {
    // red: 1 + 6 = 7 (global 7); yellow global 7 -> progress (7 - 26 + 52) % 52 = 33
    const state = customState([
      { color: 'red', tokens: [1, -1, -1, -1] },
      { color: 'yellow', tokens: [33, -1, -1, -1] },
    ])
    const rolled = rollDice(state, 6)
    expect(rolled.state.phase).toBe('awaiting_move')
    const afterSix = moveToken(rolled.state, 0)
    expect(afterSix.state.players[0].tokens[0]).toBe(7)
    expect(afterSix.state.players[1].tokens[0]).toBe(-1)
    expect(afterSix.state.currentTurn).toBe('red')
    expect(afterSix.state.phase).toBe('awaiting_roll')
    expect(afterSix.state.consecutiveSixes).toBe(1)

    const afterNonBonus = rollDice(afterSix.state, 2)
    expect(afterNonBonus.state.currentTurn).toBe('yellow')
    expect(afterNonBonus.state.consecutiveSixes).toBe(0)
  })

  it('nu cumulează bonusuri: 6 + ajungere acasă oferă o singură aruncare extra', () => {
    const state = customState([
      { color: 'red', tokens: [50, -1, -1, -1] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const rolled = rollDice(state, 6)
    expect(rolled.state.phase).toBe('awaiting_move')
    const afterSixHome = moveToken(rolled.state, 0)
    expect(afterSixHome.state.players[0].tokens[0]).toBe(56)
    expect(afterSixHome.state.currentTurn).toBe('red')
    expect(afterSixHome.state.consecutiveSixes).toBe(1)

    // No legal moves left for red with roll 2, turn passes immediately (no second bonus).
    const next = rollDice(afterSixHome.state, 2)
    expect(next.state.currentTurn).toBe('yellow')
  })

  it('anulează al treilea 6 consecutiv păstrând primele două mutări și trece rândul', () => {
    const start = createGameState(['red', 'yellow'], 'red')
    const r1 = rollDice(start, 6) // auto exit token 0 -> 0
    expect(r1.state.consecutiveSixes).toBe(1)
    expect(r1.state.players[0].tokens).toEqual([0, -1, -1, -1])

    const r2 = rollDice(r1.state, 6) // choice between token 0 (0) and token 1 (-1)
    const m2 = moveToken(r2.state, 0) // token 0 -> 6
    expect(m2.state.consecutiveSixes).toBe(2)
    expect(m2.state.players[0].tokens).toEqual([6, -1, -1, -1])

    const r3 = rollDice(m2.state, 6)
    expect(r3.state.players[0].tokens).toEqual([6, -1, -1, -1])
    expect(r3.state.currentTurn).toBe('yellow')
    expect(r3.state.phase).toBe('awaiting_roll')
    expect(r3.state.consecutiveSixes).toBe(0)
    expect(r3.events.some((e) => e.type === 'third_six_forfeited')).toBe(true)
  })

  it('contorizează un 6 fără mutare la cei trei de 6 consecutivi', () => {
    const state = customState([
      { color: 'red', tokens: [52, 56, 56, 56] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const r1 = rollDice(state, 6)
    expect(r1.state.currentTurn).toBe('red')
    expect(r1.state.consecutiveSixes).toBe(1)
    expect(r1.events).toContainEqual({
      type: 'no_moves',
      color: 'red',
      dice: 6,
      keepsTurn: true,
    })

    const r2 = rollDice(r1.state, 6)
    expect(r2.state.currentTurn).toBe('red')
    expect(r2.state.consecutiveSixes).toBe(2)

    const r3 = rollDice(r2.state, 6)
    expect(r3.state.currentTurn).toBe('yellow')
    expect(r3.state.consecutiveSixes).toBe(0)
    expect(r3.events.some((e) => e.type === 'third_six_forfeited')).toBe(true)
  })

  it('resetează contorul de 6 la orice aruncare diferită de 6, chiar și una cu bonus', () => {
    // red at 5 (6s twice -> consecutiveSixes = 2); yellow at global 7 -> progress 33
    const state = customState(
      [
        { color: 'red', tokens: [5, -1, -1, -1] },
        { color: 'yellow', tokens: [33, -1, -1, -1] },
      ],
      { consecutiveSixes: 2 },
    )
    const captureRoll = rollDice(state, 2) // 5+2=7 captures yellow, resets consecutiveSixes to 0
    expect(captureRoll.state.currentTurn).toBe('red')
    expect(captureRoll.state.consecutiveSixes).toBe(0)
    expect(captureRoll.state.players[1].tokens[0]).toBe(-1)

    const nextSix = rollDice(captureRoll.state, 6)
    expect(nextSix.state.currentTurn).toBe('red')
    expect(nextSix.state.consecutiveSixes).toBe(1)
  })
})

describe('capturare, căsuțe sigure și coexistență', () => {
  it('nu capturează pe niciuna dintre cele 8 căsuțe sigure', () => {
    for (const safeIndex of SAFE_SQUARES) {
      const redStart = safeIndex === 0 ? 0 : Math.max(0, safeIndex - 1)
      const dice = safeIndex === 0 ? 1 : safeIndex - redStart
      if (safeIndex === 0) {
        // Test landing on global 0 from yellow (progress 25 + 1 = 26 -> global 0)
        const state = customState([
          { color: 'red', tokens: [0, -1, -1, -1] },
          { color: 'yellow', tokens: [25, -1, -1, -1] },
        ], { currentTurn: 'yellow' })
        const res = rollDice(state, 1)
        expect(res.state.players[0].tokens[0]).toBe(0)
        expect(res.state.players[1].tokens[0]).toBe(26)
        expect(res.state.currentTurn).toBe('red')
        continue
      }
      const yellowProgress = (safeIndex - 26 + 52) % 52
      const state = customState([
        { color: 'red', tokens: [redStart, -1, -1, -1] },
        { color: 'yellow', tokens: [yellowProgress, -1, -1, -1] },
      ])
      const res = rollDice(state, dice)
      expect(res.state.players[0].tokens[0]).toBe(safeIndex)
      expect(res.state.players[1].tokens[0]).toBe(yellowProgress)
      expect(res.events.some((e) => e.type === 'token_captured')).toBe(false)
    }
  })

  it('permite aterizarea și trecerea peste o pereche adversă fără capturare', () => {
    // yellow pair at global 5 -> progress 31
    const state = customState([
      { color: 'red', tokens: [3, -1, -1, -1] },
      { color: 'yellow', tokens: [31, 31, -1, -1] },
    ])
    const land = rollDice(state, 2)
    expect(land.state.players[0].tokens[0]).toBe(5)
    expect(land.state.players[1].tokens).toEqual([31, 31, -1, -1])
    expect(land.events.some((e) => e.type === 'token_captured')).toBe(false)
    expect(land.state.currentTurn).toBe('yellow')

    // Passing over pair (3 + 4 = 7)
    const pass = rollDice(state, 4)
    expect(pass.state.players[0].tokens[0]).toBe(7)
    expect(pass.state.players[1].tokens).toEqual([31, 31, -1, -1])
  })

  it('după despărțirea unei perechi, capturarea dublă oferă o singură aruncare bonus', () => {
    // global 5: green pair = 44,44; yellow single = 31 (plus another token at 10); red waiting at 3
    const state = customState(
      [
        { color: 'red', tokens: [3, -1, -1, -1] },
        { color: 'green', tokens: [44, 44, -1, -1] },
        { color: 'yellow', tokens: [31, 10, -1, -1] },
      ],
      { currentTurn: 'green' },
    )
    const split = rollDice(state, 1) // green moves token 0 from 44 -> 45, leaving token 1 lone at global 5
    expect(split.state.players[1].tokens).toEqual([45, 44, -1, -1])
    expect(split.state.currentTurn).toBe('yellow')

    const yellowRoll = rollDice(split.state, 1)
    const yellowMove = moveToken(yellowRoll.state, 1) // move yellow's other token (10 -> 11), keeping token 0 at global 5
    expect(yellowMove.state.players[2].tokens).toEqual([31, 11, -1, -1])
    expect(yellowMove.state.currentTurn).toBe('red')

    // Red rolls 2 (3 -> 5, global 5) and captures both lone green and lone yellow
    const captured = rollDice(yellowMove.state, 2)
    expect(captured.state.players[0].tokens[0]).toBe(5)
    expect(captured.state.players[1].tokens).toEqual([45, -1, -1, -1])
    expect(captured.state.players[2].tokens).toEqual([-1, 11, -1, -1])
    expect(captured.events.filter((e) => e.type === 'token_captured')).toHaveLength(2)
    expect(captured.state.currentTurn).toBe('red')

    // Only one bonus roll was granted (use dice 2 -> progress 7, avoiding green's split token at global 6)
    const afterBonus = rollDice(captured.state, 2)
    expect(afterBonus.state.currentTurn).toBe('green')
  })
})

describe('timeout și prioritate la mutare automată', () => {
  it('respectă prioritatea: capturare > acasă > ieșire din bază > cel mai avansat', () => {
    // red with dice 6:
    // token 0 at 1 -> 7 captures yellow (global 7 -> yellow progress 33) [prio 4]
    // token 1 at 50 -> 56 reaches home [prio 3]
    // token 2 at -1 -> 0 exits base [prio 2]
    // token 3 at 20 -> 26 regular advance [prio 1]
    const allOptions = customState(
      [
        { color: 'red', tokens: [1, 50, -1, 20] },
        { color: 'yellow', tokens: [33, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 6 },
    )
    expect(chooseTimeoutToken(allOptions)).toBe(0)

    const noCapture = customState(
      [
        { color: 'red', tokens: [1, 50, -1, 20] },
        { color: 'yellow', tokens: [-1, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 6 },
    )
    expect(chooseTimeoutToken(noCapture)).toBe(1)

    const noHome = customState(
      [
        { color: 'red', tokens: [1, 40, -1, 20] },
        { color: 'yellow', tokens: [-1, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 6 },
    )
    expect(chooseTimeoutToken(noHome)).toBe(2)

    const onlyRegular = customState(
      [
        { color: 'red', tokens: [1, 40, 10, 20] },
        { color: 'yellow', tokens: [-1, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 3 },
    )
    expect(chooseTimeoutToken(onlyRegular)).toBe(1)
  })

  it('departajează determinist: progres mai mare, apoi index mai mic', () => {
    const tieByProgress = customState(
      [
        { color: 'red', tokens: [5, 15, -1, -1] },
        // red 5+2=7 (yellow 33), red 15+2=17 (yellow 43)
        { color: 'yellow', tokens: [33, 43, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 2 },
    )
    expect(chooseTimeoutToken(tieByProgress)).toBe(1)

    const tieByIndex = customState(
      [
        { color: 'red', tokens: [15, 15, -1, -1] },
        { color: 'yellow', tokens: [43, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 2 },
    )
    expect(chooseTimeoutToken(tieByIndex)).toBe(0)
  })

  it('applyTimeout dă eroare dacă lipsește zarul în faza awaiting_roll', () => {
    const state = createGameState(['red', 'yellow'], 'red')
    expect(() => applyTimeout(state)).toThrow()
  })

  it('applyTimeout în awaiting_roll aruncă și mută automat în același pas', () => {
    const state = customState([
      { color: 'red', tokens: [1, 50, -1, 20] },
      { color: 'yellow', tokens: [33, -1, -1, -1] },
    ])
    const res = applyTimeout(state, 6)
    expect(res.state.players[0].tokens[0]).toBe(7)
    expect(res.state.players[1].tokens[0]).toBe(-1)
    expect(res.state.players[0].active).toBe(true)
    expect(res.state.currentTurn).toBe('red')
    expect(res.state.phase).toBe('awaiting_roll')
  })

  it('applyTimeout în awaiting_move execută mutarea aleasă și lasă jucătorul activ (AFK auto-play)', () => {
    const state = customState(
      [
        { color: 'red', tokens: [5, 25, -1, -1] },
        { color: 'yellow', tokens: [-1, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 3 },
    )
    const res = applyTimeout(state)
    expect(res.state.players[0].tokens).toEqual([5, 28, -1, -1])
    expect(res.state.players[0].active).toBe(true)
    expect(res.state.currentTurn).toBe('yellow')
  })
})

describe('ieșire explicită și finalul meciului', () => {
  it('retrage pionii jucătorului care iese, îl sare la rotație și păstrează meciul în 3+', () => {
    const state = customState([
      { color: 'red', tokens: [10, 20, -1, -1] },
      { color: 'green', tokens: [5, -1, -1, -1] },
      { color: 'yellow', tokens: [15, -1, -1, -1] },
    ])
    const left = leaveMatch(state, 'red')
    expect(left.state.status).toBe('playing')
    expect(left.state.players[0].active).toBe(false)
    expect(left.state.players[0].tokens).toEqual([-1, -1, -1, -1])
    expect(left.state.currentTurn).toBe('green')

    const afterGreen = rollDice(left.state, 2)
    expect(afterGreen.state.currentTurn).toBe('yellow')

    const afterYellow = rollDice(afterGreen.state, 2)
    expect(afterYellow.state.currentTurn).toBe('green')
  })

  it('declară ultimul jucător rămas câștigător (last_player_standing)', () => {
    const state = createGameState(['red', 'yellow'], 'red')
    const res = leaveMatch(state, 'red')
    expect(res.state.status).toBe('finished')
    expect(res.state.winner).toBe('yellow')
    expect(res.state.winReason).toBe('last_player_standing')
    expect(res.events).toContainEqual({
      type: 'match_finished',
      winner: 'yellow',
      reason: 'last_player_standing',
    })
    expect(() => rollDice(res.state, 6)).toThrow()
    expect(() => leaveMatch(res.state, 'yellow')).toThrow()
  })

  it('păstrează rândul curent când iese alt jucător', () => {
    const state = customState(
      [
        { color: 'red', tokens: [10, 20, -1, -1] },
        { color: 'green', tokens: [5, -1, -1, -1] },
        { color: 'yellow', tokens: [15, -1, -1, -1] },
      ],
      { phase: 'awaiting_move', lastDice: 3 },
    )
    const left = leaveMatch(state, 'yellow')
    expect(left.state.currentTurn).toBe('red')
    expect(left.state.phase).toBe('awaiting_move')
    expect(left.state.lastDice).toBe(3)
    expect(() => leaveMatch(left.state, 'yellow')).toThrow()
  })

  it('încheie meciul imediat când al 4-lea pion ajunge acasă (fără bonus roll)', () => {
    const state = customState([
      { color: 'red', tokens: [56, 56, 56, 50] },
      { color: 'yellow', tokens: [-1, -1, -1, -1] },
    ])
    const res = rollDice(state, 6)
    expect(res.state.status).toBe('finished')
    expect(res.state.winner).toBe('red')
    expect(res.state.winReason).toBe('all_tokens_home')
    expect(res.state.players[0].tokens).toEqual([56, 56, 56, 56])
    expect(() => rollDice(res.state, 1)).toThrow()
  })
})
