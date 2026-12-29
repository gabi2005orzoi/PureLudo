import { describe, expect, it } from 'vitest'
import { createGameState, moveToken, rollDice } from '../../game/index.ts'
import type { GameState } from '../../game/index.ts'
import { buildAnimationFrames } from './animation.ts'

describe('buildAnimationFrames', () => {
  it('returnează listă goală când nu există mutare de pion', () => {
    const start = createGameState(['red', 'yellow'], 'red')
    const res = rollDice(start, 3) // no legal moves
    expect(buildAnimationFrames(start, res.state, res.events)).toEqual([])
  })

  it('construiește 1 cadru la ieșirea din bază (-1 -> 0)', () => {
    const start = createGameState(['red', 'yellow'], 'red')
    const res = rollDice(start, 6) // auto exit
    const frames = buildAnimationFrames(start, res.state, res.events)

    expect(frames).toHaveLength(1)
    expect(frames[0].state.players[0].tokens[0]).toBe(0)
    expect(frames[0].highlightGlobalIndex).toBeNull()
  })

  it('construiește câte un cadru pentru fiecare căsuță parcursă', () => {
    const state: GameState = {
      status: 'playing',
      players: [
        { color: 'red', tokens: [10, -1, -1, -1], active: true },
        { color: 'yellow', tokens: [-1, -1, -1, -1], active: true },
      ],
      currentTurn: 'red',
      phase: 'awaiting_roll',
      lastDice: null,
      consecutiveSixes: 0,
      winner: null,
      winReason: null,
    }

    const res = rollDice(state, 4) // auto-moves 10 -> 14
    const frames = buildAnimationFrames(state, res.state, res.events)

    expect(frames.map((f) => f.state.players[0].tokens[0])).toEqual([
      11, 12, 13, 14,
    ])
  })

  it('păstrează pionul capturat pe tablă până la aterizare, apoi îl trimite în bază', () => {
    // red: 3 + 2 = 5 (global 5); yellow global 5 -> progress 31
    const state: GameState = {
      status: 'playing',
      players: [
        { color: 'red', tokens: [3, 10, -1, -1], active: true },
        { color: 'yellow', tokens: [31, -1, -1, -1], active: true },
      ],
      currentTurn: 'red',
      phase: 'awaiting_move',
      lastDice: 2,
      consecutiveSixes: 0,
      winner: null,
      winReason: null,
    }

    const res = moveToken(state, 0)
    const frames = buildAnimationFrames(state, res.state, res.events)

    // 2 path frames (4, 5) + 1 capture return frame
    expect(frames).toHaveLength(3)
    expect(frames[0].state.players[0].tokens[0]).toBe(4)
    expect(frames[0].state.players[1].tokens[0]).toBe(31)
    expect(frames[1].state.players[0].tokens[0]).toBe(5)
    expect(frames[1].state.players[1].tokens[0]).toBe(31)
    expect(frames[1].highlightGlobalIndex).toBe(5)
    expect(frames[2].state.players[0].tokens[0]).toBe(5)
    expect(frames[2].state.players[1].tokens[0]).toBe(-1)
    expect(frames[2].highlightGlobalIndex).toBe(5)
  })
})
