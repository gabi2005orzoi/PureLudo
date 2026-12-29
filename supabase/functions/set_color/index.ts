import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts'
import { AuthError, requireAuthenticatedUser } from '../_shared/supabase.ts'
import {
  isValidColor,
  isValidUuid,
  mapRpcError,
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

    if (!isValidUuid(body.roomId)) {
      return errorResponse('Identificator de cameră invalid.', 400)
    }

    if (!isValidColor(body.color)) {
      return errorResponse('Culoare invalidă.', 400)
    }

    const { data, error } = await adminClient.rpc('rpc_set_color', {
      p_user_id: user.id,
      p_room_id: body.roomId,
      p_color: body.color,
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
