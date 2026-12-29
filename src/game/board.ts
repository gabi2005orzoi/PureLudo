import {
  COMMON_TRACK_MAX_PROGRESS,
  DIAGONAL_PAIRS,
  MAX_DICE,
  MIN_DICE,
  PLAYER_ORDER,
  SAFE_SQUARES,
  START_INDEX,
  START_PROGRESS,
  TRACK_LENGTH,
} from './constants.ts'
import type {
  CapturedToken,
  GameState,
  PlayerColor,
  TokenIndex,
} from './types.ts'

const TOKEN_INDICES: readonly TokenIndex[] = [0, 1, 2, 3]
const SAFE_SQUARE_SET: ReadonlySet<number> = new Set(SAFE_SQUARES)

export function isValidDice(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_DICE && value <= MAX_DICE
}

export function getGlobalTrackIndex(
  color: PlayerColor,
  progress: number,
): number | null {
  if (
    !Number.isInteger(progress) ||
    progress < START_PROGRESS ||
    progress > COMMON_TRACK_MAX_PROGRESS
  ) {
    return null
  }
  return (START_INDEX[color] + progress) % TRACK_LENGTH
}

export function isSafeSquare(globalIndex: number): boolean {
  return SAFE_SQUARE_SET.has(globalIndex)
}

export function validateAndOrderColors(
  colors: readonly PlayerColor[],
): PlayerColor[] {
  if (colors.length < 2 || colors.length > 4) {
    throw new Error('Jocul necesită între 2 și 4 jucători.')
  }

  const seen = new Set<PlayerColor>()
  for (const color of colors) {
    if (!PLAYER_ORDER.includes(color)) {
      throw new Error(`Culoare invalidă: ${String(color)}.`)
    }
    if (seen.has(color)) {
      throw new Error(`Culoare duplicată: ${color}.`)
    }
    seen.add(color)
  }

  const ordered = PLAYER_ORDER.filter((color) => seen.has(color))

  if (ordered.length === 2) {
    const isDiagonal = DIAGONAL_PAIRS.some(
      ([a, b]) => ordered[0] === a && ordered[1] === b,
    )
    if (!isDiagonal) {
      throw new Error(
        'În 2 jucători, culorile trebuie să fie pe diagonală (roșu-galben sau verde-albastru).',
      )
    }
  }

  return ordered
}

export function getCapturableTokens(
  state: GameState,
  movingColor: PlayerColor,
  globalIndex: number,
): CapturedToken[] {
  if (isSafeSquare(globalIndex)) {
    return []
  }

  const captured: CapturedToken[] = []

  for (const player of state.players) {
    if (!player.active || player.color === movingColor) {
      continue
    }

    const matchingIndices: TokenIndex[] = []
    for (const tokenIndex of TOKEN_INDICES) {
      const progress = player.tokens[tokenIndex]
      const tokenGlobal = getGlobalTrackIndex(player.color, progress)
      if (tokenGlobal === globalIndex) {
        matchingIndices.push(tokenIndex)
      }
    }

    // Only a lone opponent token of that color can be captured.
    if (matchingIndices.length === 1) {
      const capturedIndex = matchingIndices[0]
      captured.push({
        color: player.color,
        tokenIndex: capturedIndex,
        fromProgress: player.tokens[capturedIndex],
        globalIndex,
      })
    }
  }

  return captured
}
