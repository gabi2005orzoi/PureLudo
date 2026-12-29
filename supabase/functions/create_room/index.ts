import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { AuthError, requireAuthenticatedUser } from '../_shared/supabase.ts'
import {
  generateRoomCode,
  mapRpcError,
  normalizeNickname,
  readJsonBody,
} from '../_shared/validation.ts'

const MAX_CODE_ATTEMPTS = 5

Deno.serve(async (req) => {
  const preflight = handleCors(req)
  if (preflight) return preflight

  if (req.method !== 'POST') {
    return errorResponse('Metodă nepermisă.', 405)
  }

  try {
    const { user, adminClient } = await requireAuthenticatedUser(req)
    const body = await readJsonBody(req)
    const nickname = normalizeNickname(body.nickname)

    if (!nickname) {
      return errorResponse('Porecla trebuie să aibă între 2 și 16 caractere.', 400)
    }

    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = generateRoomCode()
      const { data, error } = await adminClient.rpc('rpc_create_room', {
        p_user_id: user.id,
        p_code: code,
        p_nickname: nickname,
      })

      if (!error) {
        return jsonResponse({ snapshot: data }, 200)
      }

      if (error.code === '23505') {
        continue
      }

      const mapped = mapRpcError(error)
      return errorResponse(mapped.message, mapped.status)
    }

    return errorResponse('Nu s-a putut genera un cod unic. Încearcă din nou.', 500)
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse(err.message, 401)
    }
    return errorResponse('A apărut o eroare de server.', 500)
  }
})
