import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { moveToken } from '../_shared/game/index.ts'
import {
  computeDeadlineIso,
  getUserIdForColor,
  isValidTokenIndex,
} from '../_shared/match.ts'
import type { MatchRow } from '../_shared/match.ts'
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

    if (!isValidUuid(body.matchId)) {
      return errorResponse('Identificator de meci invalid.', 400)
    }
    if (!isValidTokenIndex(body.tokenIndex)) {
      return errorResponse('Pion invalid.', 400)
    }

    const { data: matchData, error: matchError } = await adminClient
      .from('matches')
      .select(
        'id, room_id, status, state, seats, turn_user_id, version, deadline, winner_id, created_at',
      )
      .eq('id', body.matchId)
      .maybeSingle()

    if (matchError) {
      return errorResponse('Nu s-a putut încărca meciul.', 500)
    }
    if (!matchData) {
      return errorResponse('Meciul nu a fost găsit.', 404)
    }

    const match = matchData as MatchRow
    const { data: membership, error: membershipError } = await adminClient
      .from('room_players')
      .select('user_id')
      .eq('room_id', match.room_id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (membershipError) {
      return errorResponse('Nu s-a putut verifica apartenența la cameră.', 500)
    }
    // Return uniform 404 for non-members so foreign matchIds cannot probe state.
    if (!membership) {
      return errorResponse('Meciul nu a fost găsit.', 404)
    }
    if (match.status !== 'playing') {
      return errorResponse('Meciul s-a încheiat.', 409)
    }
    if (match.turn_user_id !== user.id) {
      return errorResponse('Nu este rândul tău.', 403)
    }
    if (match.state.phase !== 'awaiting_move') {
      return errorResponse('Aruncă mai întâi zarul.', 409)
    }

    let result
    try {
      result = moveToken(match.state, body.tokenIndex)
    } catch (err) {
      return errorResponse(
        err instanceof Error ? err.message : 'Mutare invalidă.',
        400,
      )
    }

    const isFinished = result.state.status === 'finished'
    const nextTurnUserId = isFinished
      ? null
      : getUserIdForColor(match.seats, result.state.currentTurn)
    const winnerId = isFinished
      ? getUserIdForColor(match.seats, result.state.winner)
      : null
    const nextDeadline = isFinished ? null : computeDeadlineIso()

    const { data, error: rpcError } = await adminClient.rpc(
      'rpc_apply_match_action',
      {
        p_match_id: match.id,
        p_actor_user_id: user.id,
        p_expected_version: match.version,
        p_next_state: result.state,
        p_next_status: result.state.status,
        p_next_turn_user_id: nextTurnUserId,
        p_next_deadline: nextDeadline,
        p_winner_id: winnerId,
        p_events: result.events,
      },
    )

    if (rpcError) {
      const mapped = mapRpcError(rpcError)
      return errorResponse(mapped.message, mapped.status)
    }

    return jsonResponse(
      {
        match: (data as { match: MatchRow }).match,
        events: result.events,
      },
      200,
    )
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse(err.message, 401)
    }
    return errorResponse('A apărut o eroare de server.', 500)
  }
})
