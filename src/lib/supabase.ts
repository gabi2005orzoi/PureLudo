import { createClient } from '@supabase/supabase-js'
import type { Session, SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
)?.trim()

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabasePublishableKey,
)

export const supabase: SupabaseClient | null =
  isSupabaseConfigured && supabaseUrl && supabasePublishableKey
    ? createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null

function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase nu este configurat. Completează VITE_SUPABASE_URL și VITE_SUPABASE_PUBLISHABLE_KEY în fișierul .env.',
    )
  }
  return supabase
}

let pendingSessionPromise: Promise<Session> | null = null

export async function ensureAnonymousSession(): Promise<Session> {
  const client = requireSupabase()

  const {
    data: { session },
    error: getSessionError,
  } = await client.auth.getSession()

  if (!getSessionError && session) {
    return session
  }

  if (!pendingSessionPromise) {
    pendingSessionPromise = (async () => {
      const { data, error } = await client.auth.signInAnonymously()
      if (error || !data.session) {
        throw new Error(
          error?.message ||
            'Nu s-a putut inițializa sesiunea anonimă. Verifică setarea Anonymous Sign-Ins în Supabase.',
        )
      }
      return data.session
    })().finally(() => {
      pendingSessionPromise = null
    })
  }

  return pendingSessionPromise
}

export async function invokeEdgeFunction<TResponse>(
  functionName: string,
  body: Record<string, unknown>,
): Promise<TResponse> {
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      'Supabase nu este configurat. Completează fișierul .env.',
    )
  }

  const session = await ensureAnonymousSession()

  let response: Response
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error(
      'Nu s-a putut contacta serverul. Verifică conexiunea la internet.',
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const serverMessage =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : null
    throw new Error(
      serverMessage || `Cererea către ${functionName} a eșuat (${response.status}).`,
    )
  }

  return payload as TResponse
}
