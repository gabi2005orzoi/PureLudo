export const PLAYER_ORDER = ['red', 'green', 'yellow', 'blue'] as const

export const START_INDEX = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
} as const

export const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47] as const

export const DIAGONAL_PAIRS = [
  ['red', 'yellow'],
  ['green', 'blue'],
] as const

export const TOKENS_PER_PLAYER = 4
export const TRACK_LENGTH = 52
export const BASE_PROGRESS = -1
export const START_PROGRESS = 0
export const COMMON_TRACK_MAX_PROGRESS = 50
export const HOME_STRETCH_START = 51
export const HOME_PROGRESS = 56
export const MAX_CONSECUTIVE_SIXES = 3
export const TURN_TIMEOUT_SECONDS = 30
export const MIN_DICE = 1
export const MAX_DICE = 6
