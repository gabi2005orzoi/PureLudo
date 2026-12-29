import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { leaveMatch } from '../_shared/game/index.ts'
import {
  computeDeadlineIso,
  findSeatColorByUserId,
  getUserIdForColor,
} from '../_shared/match.ts'
import type { MatchRow } from '../_shared/match.ts'
import { AuthError, requireAuthenticatedUser } from '../_shared/supabase.ts'
import { isValidUuid, mapRpcError, readJsonBody } from '../_shared/validation.ts'

const MAX_LEAVE_RETRIES = 3

Deno.serve(async (req) => {
  const preflight = handleCors(req)
  if (preflight) return preflight

  if (req.method !== 'POST') {
    return errorResponse('Metodă nepermisă.', 405)
  }

  try {
    const { user, adminClient } = await requireAuthenticatedUser(req)
    const body = await readJsonBody(req)

    if (!isValidUuid(body.roomId)) {
      return errorResponse('Identificator de cameră invalid.', 400)
    }

    for (let attempt = 0; attempt < MAX_LEAVE_RETRIES; attempt += 1) {
      const { data: activeMatchData, error: matchLookupError } =
        await adminClient
          .from('matches')
          .select(
            'id, room_id, status, state, seats, turn_user_id, version, deadline, winner_id, created_at',
          )
          .eq('room_id', body.roomId)
          .eq('status', 'playing')
          .maybeSingle()

      if (matchLookupError) {
        return errorResponse('Nu s-a putut verifica meciul activ.', 500)
      }

      if (activeMatchData) {
        const match = activeMatchData as MatchRow
        const seatColor = findSeatColorByUserId(match.seats, user.id)
        const playerState = seatColor
          ? match.state.players.find((p) => p.color === seatColor)
          : undefined

        if (seatColor && playerState?.active) {
          const result = leaveMatch(match.state, seatColor)
          const isFinished = result.state.status === 'finished'
          const nextTurnUserId = isFinished
            ? null
            : getUserIdForColor(match.seats, result.state.currentTurn)
          const winnerId = isFinished
            ? getUserIdForColor(match.seats, result.state.winner)
            : null
          const nextDeadline = isFinished
            ? null
            : match.state.currentTurn === seatColor
              ? computeDeadlineIso()
              : match.deadline

          const { data, error: rpcError } = await adminClient.rpc(
            'rpc_leave_match_and_room',
            {
              p_user_id: user.id,
              p_room_id: body.roomId,
              p_match_id: match.id,
              p_expected_version: match.version,
              p_next_state: result.state,
              p_next_status: result.state.status,
              p_next_turn_user_id: nextTurnUserId,
              p_next_deadline: nextDeadline,
              p_winner_id: winnerId,
              p_events: result.events,
            },
          )

          if (!rpcError) {
            return jsonResponse(data, 200)
          }

          if (rpcError.code === '40001') {
            continue
          }

          const mapped = mapRpcError(rpcError)
          return errorResponse(mapped.message, mapped.status)
        }
      }

      // No active seat in a playing match (lobby, finished, or spectator).
      const { data, error } = await adminClient.rpc('rpc_leave_room', {
        p_user_id: user.id,
        p_room_id: body.roomId,
      })

      if (error) {
        const mapped = mapRpcError(error)
        return errorResponse(mapped.message, mapped.status)
      }

      return jsonResponse(data, 200)
    }

    return errorResponse(
      'Camera s-a actualizat simultan. Încearcă din nou.',
      409,
    )
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse(err.message, 401)
    }
    return errorResponse('A apărut o eroare de server.', 500)
  }
})
