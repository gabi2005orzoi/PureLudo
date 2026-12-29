import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { executeLeaveRoom } from '../_shared/leaveRoomHandler.ts'
import { computeDeadlineIso } from '../_shared/match.ts'
import type { MatchRow } from '../_shared/match.ts'
import { AuthError, requireAuthenticatedUser } from '../_shared/supabase.ts'
import { isValidUuid, readJsonBody } from '../_shared/validation.ts'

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

    const result = await executeLeaveRoom({
      userId: user.id,
      roomId: body.roomId,
      findActiveMatch: async (roomId) => {
        const { data, error } = await adminClient
          .from('matches')
          .select(
            'id, room_id, status, state, seats, turn_user_id, version, deadline, winner_id, created_at',
          )
          .eq('room_id', roomId)
          .eq('status', 'playing')
          .maybeSingle()
        return { data: (data as MatchRow | null) ?? null, error }
      },
      callLeaveMatchAndRoom: async (params) => {
        const { data, error } = await adminClient.rpc(
          'rpc_leave_match_and_room',
          params,
        )
        return {
          data: (data as { deleted?: boolean } | null) ?? null,
          error,
        }
      },
      callLeaveRoom: async (userId, roomId) => {
        const { data, error } = await adminClient.rpc('rpc_leave_room', {
          p_user_id: userId,
          p_room_id: roomId,
        })
        return {
          data: (data as { deleted?: boolean } | null) ?? null,
          error,
        }
      },
      computeDeadline: () => computeDeadlineIso(),
    })

    if (!result.ok) {
      return errorResponse(result.error, result.status)
    }

    return jsonResponse(result.data, 200)
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse(err.message, 401)
    }
    return errorResponse('A apărut o eroare de server.', 500)
  }
})
