import type { PlayerColor } from '../../game/index.ts'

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
