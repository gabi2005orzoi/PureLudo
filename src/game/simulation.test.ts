import { describe, expect, it } from 'vitest'
import {
  BASE_PROGRESS,
  HOME_PROGRESS,
  MAX_CONSECUTIVE_SIXES,
} from './constants.ts'
import {
  applyTimeout,
  createGameState,
  getLegalMoves,
  isSingleLogicalMove,
  leaveMatch,
  moveToken,
  rollDice,
} from './engine.ts'
import type { GameState, PlayerColor } from './types.ts'

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function rollSeededDie(rng: () => number): number {
  return Math.floor(rng() * 6) + 1
}

function assertInvariant(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Invariant încălcat: ${message}`)
  }
}

function assertStateInvariants(state: GameState, checkJson = false): void {
  assertInvariant(
    state.players.length >= 2 && state.players.length <= 4,
    'număr invalid de jucători',
  )

  const colors = state.players.map((p) => p.color)
  assertInvariant(new Set(colors).size === colors.length, 'culori duplicate')
  assertInvariant(colors.includes(state.currentTurn), 'currentTurn invalid')

  for (const player of state.players) {
    assertInvariant(player.tokens.length === 4, 'număr invalid de pioni')
    for (const progress of player.tokens) {
      assertInvariant(
        Number.isInteger(progress) &&
          progress >= BASE_PROGRESS &&
          progress <= HOME_PROGRESS,
        `progres invalid ${progress} pentru ${player.color}`,
      )
    }
    if (!player.active) {
      assertInvariant(
        player.tokens.every((t) => t === BASE_PROGRESS),
        `jucător inactiv ${player.color} are pioni pe tablă`,
      )
    }
  }

  assertInvariant(
    state.consecutiveSixes >= 0 &&
      state.consecutiveSixes < MAX_CONSECUTIVE_SIXES,
    `consecutiveSixes invalid: ${state.consecutiveSixes}`,
  )

  if (state.lastDice !== null) {
    assertInvariant(
      Number.isInteger(state.lastDice) &&
        state.lastDice >= 1 &&
        state.lastDice <= 6,
      `lastDice invalid: ${state.lastDice}`,
    )
  }

  const activePlayers = state.players.filter((p) => p.active)

  if (state.status === 'playing') {
    assertInvariant(state.winner === null, 'winner trebuie să fie null în timpul meciului')
    assertInvariant(state.winReason === null, 'winReason trebuie să fie null în timpul meciului')
    assertInvariant(activePlayers.length >= 2, 'mai puțin de 2 jucători activi')

    const current = state.players.find((p) => p.color === state.currentTurn)
    assertInvariant(current?.active === true, 'currentTurn trebuie să fie activ')

    if (state.phase === 'awaiting_move') {
      assertInvariant(state.lastDice !== null, 'lastDice lipsește în awaiting_move')
      const legal = getLegalMoves(state)
      assertInvariant(legal.length >= 2, 'awaiting_move trebuie să aibă cel puțin 2 mutări')
      assertInvariant(
        !isSingleLogicalMove(legal),
        'awaiting_move nu trebuie să aibă o singură mutare logică',
      )
    }
  } else {
    assertInvariant(state.winner !== null, 'winner lipsește la final')
    assertInvariant(state.winReason !== null, 'winReason lipsește la final')
    assertInvariant(state.consecutiveSixes === 0, 'consecutiveSixes trebuie să fie 0 la final')
    if (state.winReason === 'all_tokens_home') {
      const winnerPlayer = state.players.find((p) => p.color === state.winner)
      assertInvariant(
        winnerPlayer?.tokens.every((t) => t === HOME_PROGRESS) === true,
        'câștigătorul all_tokens_home trebuie să aibă toți pionii la 56',
      )
    } else {
      assertInvariant(
        activePlayers.length === 1 && activePlayers[0].color === state.winner,
        'câștigătorul last_player_standing trebuie să fie singurul activ',
      )
    }
  }

  if (checkJson) {
    // State must remain fully JSON-serializable.
    expect(JSON.parse(JSON.stringify(state))).toEqual(state)
  }
}

function runSimulatedMatch(
  colors: readonly PlayerColor[],
  seed: number,
  options: { useTimeouts?: boolean; leaveAtStep?: number } = {},
): GameState {
  const rng = createSeededRng(seed)
  const firstColor = colors[Math.floor(rng() * colors.length)]
  let state = createGameState(colors, firstColor)
  assertStateInvariants(state, true)

  const maxSteps = 5000
  let steps = 0

  while (state.status === 'playing' && steps < maxSteps) {
    steps += 1

    if (options.leaveAtStep !== undefined && steps === options.leaveAtStep) {
      const activeColors = state.players
        .filter((p) => p.active)
        .map((p) => p.color)
      const leaving = activeColors[Math.floor(rng() * activeColors.length)]
      state = leaveMatch(state, leaving).state
      assertStateInvariants(state, true)
      continue
    }

    const useTimeout = options.useTimeouts === true && rng() < 0.25

    if (state.phase === 'awaiting_roll') {
      const dice = rollSeededDie(rng)
      state = useTimeout
        ? applyTimeout(state, dice).state
        : rollDice(state, dice).state
    } else {
      if (useTimeout) {
        state = applyTimeout(state).state
      } else {
        const legal = getLegalMoves(state)
        const picked = legal[Math.floor(rng() * legal.length)]
        state = moveToken(state, picked.tokenIndex).state
      }
    }

    assertStateInvariants(state, steps % 50 === 0)
  }

  assertStateInvariants(state, true)
  expect(state.status).toBe('finished')
  return state
}

describe('simulare deterministă cu seed', () => {
  it('finalizează 30 de meciuri în 2 jucători (ambele diagonale) cu stare validă', () => {
    for (let i = 0; i < 30; i += 1) {
      const pair: readonly PlayerColor[] =
        i % 2 === 0 ? ['red', 'yellow'] : ['green', 'blue']
      const finalState = runSimulatedMatch(pair, 1000 + i)
      expect(finalState.winReason).toBe('all_tokens_home')
    }
  })

  it('finalizează 30 de meciuri în 3 jucători cu stare validă', () => {
    for (let i = 0; i < 30; i += 1) {
      const finalState = runSimulatedMatch(
        ['red', 'green', 'yellow'],
        2000 + i,
      )
      expect(finalState.winReason).toBe('all_tokens_home')
    }
  })

  it('finalizează 30 de meciuri în 4 jucători cu stare validă', () => {
    for (let i = 0; i < 30; i += 1) {
      const finalState = runSimulatedMatch(
        ['red', 'green', 'yellow', 'blue'],
        3000 + i,
      )
      expect(finalState.winReason).toBe('all_tokens_home')
    }
  })

  it('finalizează meciuri cu timeout-uri automate și ieșiri pe parcurs', () => {
    for (let i = 0; i < 20; i += 1) {
      const colors: readonly PlayerColor[] =
        i % 2 === 0
          ? ['red', 'green', 'yellow']
          : ['red', 'green', 'yellow', 'blue']
      const finalState = runSimulatedMatch(colors, 4000 + i, {
        useTimeouts: true,
        leaveAtStep: 15 + (i % 20),
      })
      expect(['all_tokens_home', 'last_player_standing']).toContain(
        finalState.winReason,
      )
    }
  })
})
