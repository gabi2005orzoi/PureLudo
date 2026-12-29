import type { PLAYER_ORDER } from './constants.ts'

export type PlayerColor = (typeof PLAYER_ORDER)[number]

export type TokenIndex = 0 | 1 | 2 | 3

export type TokensTuple = [number, number, number, number]

export type PlayerState = {
  color: PlayerColor
  tokens: TokensTuple
  active: boolean
}

export type GamePhase = 'awaiting_roll' | 'awaiting_move'

export type MatchStatus = 'playing' | 'finished'

export type WinReason = 'all_tokens_home' | 'last_player_standing'

export type GameState = {
  status: MatchStatus
  players: PlayerState[]
  currentTurn: PlayerColor
  phase: GamePhase
  lastDice: number | null
  consecutiveSixes: number
  winner: PlayerColor | null
  winReason: WinReason | null
}

export type CapturedToken = {
  color: PlayerColor
  tokenIndex: TokenIndex
  fromProgress: number
  globalIndex: number
}

export type LegalMove = {
  tokenIndex: TokenIndex
  from: number
  to: number
  exitsBase: boolean
  reachesHome: boolean
  captures: CapturedToken[]
}

export type GameEvent =
  | {
      type: 'dice_rolled'
      color: PlayerColor
      dice: number
      consecutiveSixes: number
    }
  | {
      type: 'third_six_forfeited'
      color: PlayerColor
    }
  | {
      type: 'no_moves'
      color: PlayerColor
      dice: number
      keepsTurn: boolean
    }
  | {
      type: 'token_moved'
      color: PlayerColor
      tokenIndex: TokenIndex
      from: number
      to: number
      dice: number
      auto: boolean
    }
  | {
      type: 'token_captured'
      byColor: PlayerColor
      capturedColor: PlayerColor
      capturedTokenIndex: TokenIndex
      globalIndex: number
    }
  | {
      type: 'player_left'
      color: PlayerColor
    }
  | {
      type: 'turn_changed'
      from: PlayerColor
      to: PlayerColor
    }
  | {
      type: 'match_finished'
      winner: PlayerColor
      reason: WinReason
    }

export type ActionResult = {
  state: GameState
  events: GameEvent[]
}
