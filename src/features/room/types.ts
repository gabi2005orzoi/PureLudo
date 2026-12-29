import type { GameEvent, GameState, PlayerColor } from '../../game/index.ts'

export type RoomStatus = 'lobby' | 'playing' | 'finished'

export type Room = {
  id: string
  code: string
  host_id: string
  status: RoomStatus
  created_at: string
}

export type RoomPlayer = {
  room_id: string
  user_id: string
  nickname: string
  color: PlayerColor
  ready: boolean
  wins: number
  joined_at: string
  last_seen: string
}

export type RoomSnapshot = {
  room: Room
  players: RoomPlayer[]
}

export type MatchSeat = {
  user_id: string
  nickname: string
}

export type MatchSeats = Partial<Record<PlayerColor, MatchSeat>>

export type MatchRecord = {
  id: string
  room_id: string
  status: 'playing' | 'finished'
  state: GameState
  seats: MatchSeats
  turn_user_id: string | null
  version: number
  deadline: string | null
  winner_id: string | null
  created_at: string
}

export type MatchTransition = {
  prevState: GameState
  nextMatch: MatchRecord
  events: GameEvent[]
}
