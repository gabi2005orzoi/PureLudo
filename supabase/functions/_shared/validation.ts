export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6
export const ALLOWED_COLORS = ['red', 'green', 'yellow', 'blue'] as const

const ROOM_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function normalizeNickname(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  if (trimmed.length < 2 || trimmed.length > 16) {
    return null
  }
  return trimmed
}

export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const normalized = raw.replace(/\s+/g, '').toUpperCase()
  if (!ROOM_CODE_REGEX.test(normalized)) {
    return null
  }
  return normalized
}

export function isValidUuid(raw: unknown): raw is string {
  return typeof raw === 'string' && UUID_REGEX.test(raw)
}

export function isValidColor(
  raw: unknown,
): raw is (typeof ALLOWED_COLORS)[number] {
  return (
    typeof raw === 'string' &&
    (ALLOWED_COLORS as readonly string[]).includes(raw)
  )
}

export function generateRoomCode(): string {
  const alphabetLen = ROOM_CODE_ALPHABET.length
  const limit = Math.floor(256 / alphabetLen) * alphabetLen
  let code = ''

  while (code.length < ROOM_CODE_LENGTH) {
    const bytes = new Uint8Array(ROOM_CODE_LENGTH * 2)
    crypto.getRandomValues(bytes)
    for (const byte of bytes) {
      if (byte >= limit) {
        continue
      }
      code += ROOM_CODE_ALPHABET[byte % alphabetLen]
      if (code.length === ROOM_CODE_LENGTH) {
        break
      }
    }
  }

  return code
}

export type PostgrestLikeError = {
  code?: string
  message?: string
}

export function mapRpcError(error: PostgrestLikeError): {
  status: number
  message: string
} {
  switch (error.code) {
    case 'P0002':
      return { status: 404, message: error.message || 'Camera nu a fost găsită.' }
    case '42501':
      return {
        status: 403,
        message: error.message || 'Nu ai permisiune pentru această acțiune.',
      }
    case '23505':
    case 'P0001':
    case '40001':
      return {
        status: 409,
        message: error.message || 'Acțiunea nu poate fi efectuată acum.',
      }
    case '22023':
      return { status: 400, message: error.message || 'Date invalide.' }
    default:
      return {
        status: 500,
        message: 'A apărut o eroare de server. Încearcă din nou.',
      }
  }
}

export async function readJsonBody(
  req: Request,
): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json()
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return {}
  } catch {
    return {}
  }
}
