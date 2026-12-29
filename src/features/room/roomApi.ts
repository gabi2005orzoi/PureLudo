import type { PlayerColor } from '../../game/index.ts'
import { invokeEdgeFunction, supabase } from '../../lib/supabase.ts'
import type { Room, RoomPlayer, RoomSnapshot } from './types.ts'

export async function fetchRoomSnapshotById(
  roomId: string,
): Promise<RoomSnapshot | null> {
  if (!supabase) {
    return null
  }

  const { data: roomData, error: roomError } = await supabase
    .from('rooms')
    .select('id, code, host_id, status, created_at')
    .eq('id', roomId)
    .maybeSingle()

  if (roomError) {
    throw new Error('Nu s-a putut încărca starea camerei.')
  }

  if (!roomData) {
    return null
  }

  const { data: playersData, error: playersError } = await supabase
    .from('room_players')
    .select(
      'room_id, user_id, nickname, color, ready, wins, joined_at, last_seen',
    )
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true })
    .order('user_id', { ascending: true })

  if (playersError) {
    throw new Error('Nu s-a putut încărca lista de jucători.')
  }

  return {
    room: roomData as Room,
    players: (playersData ?? []) as RoomPlayer[],
  }
}

export async function fetchCurrentRoomForUser(
  userId: string,
): Promise<RoomSnapshot | null> {
  if (!supabase) {
    return null
  }

  const { data, error } = await supabase
    .from('room_players')
    .select('room_id')
    .eq('user_id', userId)
    .order('joined_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    throw new Error('Nu s-a putut verifica camera curentă.')
  }

  if (!data) {
    return null
  }

  return fetchRoomSnapshotById((data as { room_id: string }).room_id)
}

export async function createRoom(nickname: string): Promise<RoomSnapshot> {
  const res = await invokeEdgeFunction<{ snapshot: RoomSnapshot }>(
    'create_room',
    { nickname },
  )
  return res.snapshot
}

export async function joinRoom(
  code: string,
  nickname: string,
): Promise<RoomSnapshot> {
  const res = await invokeEdgeFunction<{ snapshot: RoomSnapshot }>(
    'join_room',
    { code, nickname },
  )
  return res.snapshot
}

export async function leaveRoom(
  roomId: string,
): Promise<{ deleted: boolean; snapshot: RoomSnapshot | null }> {
  return invokeEdgeFunction<{
    deleted: boolean
    snapshot: RoomSnapshot | null
  }>('leave_room', { roomId })
}

export async function setPlayerColor(
  roomId: string,
  color: PlayerColor,
): Promise<RoomSnapshot> {
  const res = await invokeEdgeFunction<{ snapshot: RoomSnapshot }>(
    'set_color',
    { roomId, color },
  )
  return res.snapshot
}

export async function setPlayerReady(
  roomId: string,
  ready: boolean,
): Promise<RoomSnapshot> {
  const res = await invokeEdgeFunction<{ snapshot: RoomSnapshot }>(
    'set_ready',
    { roomId, ready },
  )
  return res.snapshot
}
