import { TURN_TIMEOUT_SECONDS } from './game/index.ts'
import type { GameState, PlayerColor, TokenIndex } from './game/index.ts'

export type MatchSeat = {
  user_id: string
  nickname: string
}

export type MatchSeats = Partial<Record<PlayerColor, MatchSeat>>

export type MatchRow = {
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

export function randomInt(maxExclusive: number): number {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive
  let value: number
  do {
    crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return value % maxExclusive
}

export function rollCryptographicDie(): number {
  return randomInt(6) + 1
}

export function computeDeadlineIso(seconds = TURN_TIMEOUT_SECONDS): string {
  return new Date(Date.now() + seconds * 1000).toISOString()
}

export function getUserIdForColor(
  seats: MatchSeats,
  color: PlayerColor | null,
): string | null {
  if (!color) return null
  return seats[color]?.user_id ?? null
}

export function findSeatColorByUserId(
  seats: MatchSeats,
  userId: string,
): PlayerColor | null {
  for (const [color, seat] of Object.entries(seats) as Array<
    [PlayerColor, MatchSeat | undefined]
  >) {
    if (seat?.user_id === userId) {
      return color
    }
  }
  return null
}

export function isValidTokenIndex(raw: unknown): raw is TokenIndex {
  return (
    typeof raw === 'number' &&
    Number.isInteger(raw) &&
    raw >= 0 &&
    raw <= 3
  )
}
