import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { AuthError, requireAuthenticatedUser } from '../_shared/supabase.ts'
import {
  mapRpcError,
  normalizeNickname,
  normalizeRoomCode,
  readJsonBody,
} from '../_shared/validation.ts'

Deno.serve(async (req) => {
  const preflight = handleCors(req)
  if (preflight) return preflight

  if (req.method !== 'POST') {
    return errorResponse('Metodă nepermisă.', 405)
  }

  try {
    const { user, adminClient } = await requireAuthenticatedUser(req)
    const body = await readJsonBody(req)

    const code = normalizeRoomCode(body.code)
    if (!code) {
      return errorResponse(
        'Codul camerei trebuie să aibă 6 caractere valide (fără O, 0, I, 1).',
        400,
      )
    }

    const nickname = normalizeNickname(body.nickname)
    if (!nickname) {
      return errorResponse('Porecla trebuie să aibă între 2 și 16 caractere.', 400)
    }

    const { data, error } = await adminClient.rpc('rpc_join_room', {
      p_user_id: user.id,
      p_code: code,
      p_nickname: nickname,
    })

    if (error) {
      const mapped = mapRpcError(error)
      return errorResponse(mapped.message, mapped.status)
    }

    return jsonResponse({ snapshot: data }, 200)
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse(err.message, 401)
    }
    return errorResponse('A apărut o eroare de server.', 500)
  }
})
