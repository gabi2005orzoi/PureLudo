import { leaveMatch } from './game/index.ts'
import type { GameEvent, GameState, PlayerColor } from './game/index.ts'
import { findSeatColorByUserId, getUserIdForColor } from './match.ts'
import type { MatchRow } from './match.ts'
import { mapRpcError } from './validation.ts'
import type { PostgrestLikeError } from './validation.ts'

export const MAX_LEAVE_RETRIES = 3

export type LeaveMatchAndRoomParams = {
  p_user_id: string
  p_room_id: string
  p_match_id: string
  p_expected_version: number
  p_next_state: GameState
  p_next_status: 'playing' | 'finished'
  p_next_turn_user_id: string | null
  p_next_deadline: string | null
  p_winner_id: string | null
  p_events: GameEvent[]
}

export type LeaveRoomDeps = {
  userId: string
  roomId: string
  findActiveMatch: (
    roomId: string,
  ) => Promise<{ data: MatchRow | null; error: PostgrestLikeError | null }>
  callLeaveMatchAndRoom: (
    params: LeaveMatchAndRoomParams,
  ) => Promise<{
    data: { deleted?: boolean } | null
    error: PostgrestLikeError | null
  }>
  callLeaveRoom: (
    userId: string,
    roomId: string,
  ) => Promise<{
    data: { deleted?: boolean } | null
    error: PostgrestLikeError | null
  }>
  computeDeadline: () => string
}

export type LeaveRoomResult =
  | { ok: true; data: { deleted: boolean } }
  | { ok: false; status: number; error: string }

export async function executeLeaveRoom(
  deps: LeaveRoomDeps,
): Promise<LeaveRoomResult> {
  for (let attempt = 0; attempt < MAX_LEAVE_RETRIES; attempt += 1) {
    const { data: activeMatch, error: matchLookupError } =
      await deps.findActiveMatch(deps.roomId)

    if (matchLookupError) {
      return {
        ok: false,
        status: 500,
        error: 'Nu s-a putut verifica meciul activ.',
      }
    }

    if (activeMatch) {
      const seatColor: PlayerColor | null = findSeatColorByUserId(
        activeMatch.seats,
        deps.userId,
      )
      const playerState = seatColor
        ? activeMatch.state.players.find((p) => p.color === seatColor)
        : undefined

      if (seatColor && playerState?.active) {
        const result = leaveMatch(activeMatch.state, seatColor)
        const isFinished = result.state.status === 'finished'
        const nextTurnUserId = isFinished
          ? null
          : getUserIdForColor(activeMatch.seats, result.state.currentTurn)
        const winnerId = isFinished
          ? getUserIdForColor(activeMatch.seats, result.state.winner)
          : null
        const nextDeadline = isFinished
          ? null
          : activeMatch.state.currentTurn === seatColor
            ? deps.computeDeadline()
            : activeMatch.deadline

        const { data, error: rpcError } = await deps.callLeaveMatchAndRoom({
          p_user_id: deps.userId,
          p_room_id: deps.roomId,
          p_match_id: activeMatch.id,
          p_expected_version: activeMatch.version,
          p_next_state: result.state,
          p_next_status: result.state.status,
          p_next_turn_user_id: nextTurnUserId,
          p_next_deadline: nextDeadline,
          p_winner_id: winnerId,
          p_events: result.events,
        })

        if (!rpcError) {
          return { ok: true, data: { deleted: Boolean(data?.deleted) } }
        }

        if (rpcError.code === '40001') {
          continue
        }

        const mapped = mapRpcError(rpcError)
        return { ok: false, status: mapped.status, error: mapped.message }
      }
    }

    const { data, error } = await deps.callLeaveRoom(deps.userId, deps.roomId)

    if (!error) {
      return { ok: true, data: { deleted: Boolean(data?.deleted) } }
    }

    // Handle race where a match started between findActiveMatch and rpc_leave_room lock.
    if (error.code === '40001') {
      continue
    }

    const mapped = mapRpcError(error)
    return { ok: false, status: mapped.status, error: mapped.message }
  }

  return {
    ok: false,
    status: 409,
    error: 'Camera s-a actualizat simultan. Încearcă din nou.',
  }
}
