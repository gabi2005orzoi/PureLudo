import type { GameEvent, TokenIndex } from '../../game/index.ts'
import { invokeEdgeFunction, supabase } from '../../lib/supabase.ts'
import type { MatchRecord } from './types.ts'

export async function fetchLatestMatchForRoom(
  roomId: string,
): Promise<MatchRecord | null> {
  if (!supabase) {
    return null
  }

  const { data, error } = await supabase
    .from('matches')
    .select(
      'id, room_id, status, state, seats, turn_user_id, version, deadline, winner_id, created_at',
    )
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    throw new Error('Nu s-a putut încărca meciul curent.')
  }

  return (data as MatchRecord | null) ?? null
}

export async function fetchMatchEventsForVersion(
  matchId: string,
  version: number,
): Promise<GameEvent[]> {
  if (!supabase) {
    return []
  }

  const { data, error } = await supabase
    .from('match_events')
    .select('payload')
    .eq('match_id', matchId)
    .eq('version', version)
    .order('id', { ascending: true })

  if (error || !data) {
    return []
  }

  return data
    .map((row) => (row as { payload?: unknown }).payload)
    .filter(
      (payload): payload is GameEvent =>
        payload !== null &&
        typeof payload === 'object' &&
        'type' in payload &&
        typeof (payload as { type?: unknown }).type === 'string',
    )
}

export async function startMatch(roomId: string): Promise<MatchRecord> {
  const res = await invokeEdgeFunction<{ match: MatchRecord }>('start_match', {
    roomId,
  })
  return res.match
}

export async function rollMatchDice(
  matchId: string,
): Promise<{ match: MatchRecord; events: GameEvent[] }> {
  return invokeEdgeFunction<{ match: MatchRecord; events: GameEvent[] }>(
    'roll_dice',
    { matchId },
  )
}

export async function moveMatchToken(
  matchId: string,
  tokenIndex: TokenIndex,
): Promise<{ match: MatchRecord; events: GameEvent[] }> {
  return invokeEdgeFunction<{ match: MatchRecord; events: GameEvent[] }>(
    'move_token',
    { matchId, tokenIndex },
  )
}
