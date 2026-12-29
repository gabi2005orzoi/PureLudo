import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { createGameState } from '../_shared/game/index.ts'
import type { PlayerColor } from '../_shared/game/index.ts'
import {
  computeDeadlineIso,
  getUserIdForColor,
  randomInt,
} from '../_shared/match.ts'
import type { MatchSeats } from '../_shared/match.ts'
import { AuthError, requireAuthenticatedUser } from '../_shared/supabase.ts'
import { isValidUuid, mapRpcError, readJsonBody } from '../_shared/validation.ts'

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

    const { data: room, error: roomError } = await adminClient
      .from('rooms')
      .select('id, host_id, status')
      .eq('id', body.roomId)
      .maybeSingle()

    if (roomError) {
      return errorResponse('Nu s-a putut încărca camera.', 500)
    }
    if (!room) {
      return errorResponse('Camera nu a fost găsită.', 404)
    }
    if (room.status !== 'lobby') {
      return errorResponse('Meciul poate fi pornit doar din lobby.', 409)
    }
    if (room.host_id !== user.id) {
      return errorResponse('Doar gazda poate porni meciul.', 403)
    }

    const { data: players, error: playersError } = await adminClient
      .from('room_players')
      .select('user_id, nickname, color, ready')
      .eq('room_id', body.roomId)
      .order('joined_at', { ascending: true })
      .order('user_id', { ascending: true })

    if (playersError || !players) {
      return errorResponse('Nu s-au putut încărca jucătorii.', 500)
    }

    if (players.length < 2 || players.length > 4) {
      return errorResponse('Meciul necesită între 2 și 4 jucători.', 409)
    }

    const unready = players.some(
      (p) => p.user_id !== room.host_id && !p.ready,
    )
    if (unready) {
      return errorResponse('Toți jucătorii trebuie să apese „Pregătit”.', 409)
    }

    const seats: MatchSeats = {}
    const colors: PlayerColor[] = []
    for (const player of players) {
      const color = player.color as PlayerColor
      colors.push(color)
      seats[color] = {
        user_id: player.user_id,
        nickname: player.nickname,
      }
    }

    const firstColor = colors[randomInt(colors.length)]
    let initialState
    try {
      initialState = createGameState(colors, firstColor)
    } catch (err) {
      return errorResponse(
        err instanceof Error ? err.message : 'Configurație invalidă de culori.',
        400,
      )
    }

    const turnUserId = getUserIdForColor(seats, initialState.currentTurn)
    const { data: match, error: rpcError } = await adminClient.rpc(
      'rpc_start_match',
      {
        p_user_id: user.id,
        p_room_id: body.roomId,
        p_initial_state: initialState,
        p_seats: seats,
        p_turn_user_id: turnUserId,
        p_deadline: computeDeadlineIso(),
      },
    )

    if (rpcError) {
      const mapped = mapRpcError(rpcError)
      return errorResponse(mapped.message, mapped.status)
    }

    return jsonResponse({ match }, 200)
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse(err.message, 401)
    }
    return errorResponse('A apărut o eroare de server.', 500)
  }
})
