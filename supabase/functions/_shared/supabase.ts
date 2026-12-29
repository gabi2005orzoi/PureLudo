import { createClient } from 'npm:@supabase/supabase-js@2'
import type { SupabaseClient, User } from 'npm:@supabase/supabase-js@2'

export class AuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthError'
  }
}

export type AuthenticatedContext = {
  user: User
  adminClient: SupabaseClient
}

export async function requireAuthenticatedUser(
  req: Request,
): Promise<AuthenticatedContext> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    throw new Error('Serverul Supabase nu este configurat complet.')
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthError('Lipsește autentificarea. Reîncarcă pagina.')
  }

  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    throw new AuthError('Token de autentificare invalid.')
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const {
    data: { user },
    error,
  } = await authClient.auth.getUser(token)

  if (error || !user) {
    throw new AuthError('Sesiunea a expirat. Reîncarcă pagina.')
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  return { user, adminClient }
}
