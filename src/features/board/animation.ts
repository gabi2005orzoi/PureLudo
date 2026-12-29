import { BASE_PROGRESS } from '../../game/index.ts'
import type { GameEvent, GameState, PlayerState, TokensTuple } from '../../game/index.ts'

export type AnimationFrame = {
  state: GameState
  durationMs: number
  transitionMs: number
  highlightGlobalIndex: number | null
}

const STEP_DURATION_MS = 135
const STEP_TRANSITION_MS = 115
const EXIT_BASE_DURATION_MS = 180
const EXIT_BASE_TRANSITION_MS = 160
const CAPTURE_LAND_HOLD_MS = 180
const CAPTURE_RETURN_DURATION_MS = 260
const CAPTURE_RETURN_TRANSITION_MS = 220

function clonePlayers(players: readonly PlayerState[]): PlayerState[] {
  return players.map((player) => ({
    color: player.color,
    tokens: [
      player.tokens[0],
      player.tokens[1],
      player.tokens[2],
      player.tokens[3],
    ] as TokensTuple,
    active: player.active,
  }))
}

export function buildAnimationFrames(
  prevState: GameState,
  _nextState: GameState,
  events: readonly GameEvent[],
): AnimationFrame[] {
  const moveEvent = events.find((event) => event.type === 'token_moved')
  if (!moveEvent) {
    return []
  }

  const captureEvents = events.filter(
    (event) => event.type === 'token_captured',
  )

  const frames: AnimationFrame[] = []
  const basePlayers = clonePlayers(prevState.players)

  const makeFrameState = (players: PlayerState[]): GameState => ({
    status: 'playing',
    players,
    currentTurn: moveEvent.color,
    phase: 'awaiting_move',
    lastDice: moveEvent.dice,
    consecutiveSixes: prevState.consecutiveSixes,
    winner: null,
    winReason: null,
  })

  if (moveEvent.from === BASE_PROGRESS) {
    const stepPlayers = clonePlayers(basePlayers)
    const mover = stepPlayers.find((p) => p.color === moveEvent.color)
    if (mover) {
      mover.tokens[moveEvent.tokenIndex] = moveEvent.to
    }
    frames.push({
      state: makeFrameState(stepPlayers),
      durationMs: EXIT_BASE_DURATION_MS,
      transitionMs: EXIT_BASE_TRANSITION_MS,
      highlightGlobalIndex: null,
    })
  } else {
    for (let p = moveEvent.from + 1; p <= moveEvent.to; p += 1) {
      const stepPlayers = clonePlayers(basePlayers)
      const mover = stepPlayers.find((pl) => pl.color === moveEvent.color)
      if (mover) {
        mover.tokens[moveEvent.tokenIndex] = p
      }
      frames.push({
        state: makeFrameState(stepPlayers),
        durationMs: STEP_DURATION_MS,
        transitionMs: STEP_TRANSITION_MS,
        highlightGlobalIndex: null,
      })
    }
  }

  if (captureEvents.length > 0 && frames.length > 0) {
    const landingIndex = captureEvents[0].globalIndex
    const lastFrame = frames[frames.length - 1]
    frames[frames.length - 1] = {
      ...lastFrame,
      durationMs: CAPTURE_LAND_HOLD_MS,
      highlightGlobalIndex: landingIndex,
    }

    const returnPlayers = clonePlayers(lastFrame.state.players)
    for (const capture of captureEvents) {
      const victim = returnPlayers.find(
        (player) => player.color === capture.capturedColor,
      )
      if (victim) {
        victim.tokens[capture.capturedTokenIndex] = BASE_PROGRESS
      }
    }

    frames.push({
      state: makeFrameState(returnPlayers),
      durationMs: CAPTURE_RETURN_DURATION_MS,
      transitionMs: CAPTURE_RETURN_TRANSITION_MS,
      highlightGlobalIndex: landingIndex,
    })
  }

  return frames
}
