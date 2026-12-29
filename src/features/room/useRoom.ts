import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerColor } from '../../game/index.ts'
import {
  ensureAnonymousSession,
  isSupabaseConfigured,
  supabase,
} from '../../lib/supabase.ts'
import {
  createRoom as apiCreateRoom,
  fetchCurrentRoomForUser,
  fetchRoomSnapshotById,
  joinRoom as apiJoinRoom,
  leaveRoom as apiLeaveRoom,
  setPlayerColor as apiSetPlayerColor,
  setPlayerReady as apiSetPlayerReady,
} from './roomApi.ts'
import type { RoomSnapshot } from './types.ts'

const EMPTY_ONLINE_SET: Set<string> = new Set()

function clearRoomQueryParam(): void {
  if (typeof window === 'undefined') {
    return
  }
  const url = new URL(window.location.href)
  if (url.searchParams.has('room')) {
    url.searchParams.delete('room')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }
}

export function useRoom() {
  const [userId, setUserId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null)
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(
    () => new Set(),
  )
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured)
  const [busy, setBusy] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const refreshTimerRef = useRef<number | null>(null)
  const activeRoomId = snapshot?.room.id ?? null

  const refreshRoom = useCallback(async (roomId: string) => {
    try {
      const next = await fetchRoomSnapshotById(roomId)
      setSnapshot((current) => {
        if (current && current.room.id !== roomId) {
          return current
        }
        return next
      })
    } catch {
      // Keep current UI state on transient reconnect error.
    }
  }, [])

  const scheduleRefresh = useCallback(
    (roomId: string) => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current)
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null
        void refreshRoom(roomId)
      }, 80)
    },
    [refreshRoom],
  )

  // Initial anonymous sign-in + automatic rejoin after refresh.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      return
    }

    let cancelled = false

    async function init() {
      try {
        const session = await ensureAnonymousSession()
        if (cancelled) return
        setUserId(session.user.id)

        const restored = await fetchCurrentRoomForUser(session.user.id)
        if (cancelled) return
        setSnapshot(restored)
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Nu s-a putut conecta la server.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void init()
    return () => {
      cancelled = true
    }
  }, [])

  // Realtime subscription + Presence for the active room.
  // On DELETE events, RLS does not apply and payload.old only contains the PK,
  // so we never filter DELETE by room_id or inspect old non-PK columns; we reload state.
  useEffect(() => {
    if (!supabase || !activeRoomId || !userId) {
      return
    }

    const client = supabase
    const roomId = activeRoomId

    const channel = client.channel(`room:${roomId}`, {
      config: {
        presence: {
          key: userId,
        },
      },
    })

    const syncPresence = () => {
      const state = channel.presenceState()
      const ids = new Set<string>(Object.keys(state))
      setOnlineUserIds(ids)
    }

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${roomId}`,
        },
        () => scheduleRefresh(roomId),
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'rooms',
        },
        () => scheduleRefresh(roomId),
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'room_players',
          filter: `room_id=eq.${roomId}`,
        },
        () => scheduleRefresh(roomId),
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'room_players',
          filter: `room_id=eq.${roomId}`,
        },
        () => scheduleRefresh(roomId),
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'room_players',
        },
        () => scheduleRefresh(roomId),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({ user_id: userId })
          scheduleRefresh(roomId)
        }
      })

    const handleOnlineOrVisible = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh(roomId)
      }
    }

    window.addEventListener('online', handleOnlineOrVisible)
    document.addEventListener('visibilitychange', handleOnlineOrVisible)

    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current)
        refreshTimerRef.current = null
      }
      window.removeEventListener('online', handleOnlineOrVisible)
      document.removeEventListener('visibilitychange', handleOnlineOrVisible)
      void client.removeChannel(channel)
    }
  }, [activeRoomId, scheduleRefresh, userId])

  const createRoom = useCallback(async (nickname: string) => {
    setBusy(true)
    setError(null)
    try {
      const next = await apiCreateRoom(nickname)
      setSnapshot(next)
      clearRoomQueryParam()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nu s-a putut crea camera.',
      )
    } finally {
      setBusy(false)
    }
  }, [])

  const joinRoom = useCallback(async (code: string, nickname: string) => {
    setBusy(true)
    setError(null)
    try {
      const next = await apiJoinRoom(code, nickname)
      setSnapshot(next)
      clearRoomQueryParam()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nu s-a putut intra în cameră.',
      )
    } finally {
      setBusy(false)
    }
  }, [])

  const leaveRoom = useCallback(async () => {
    if (!activeRoomId) return
    setBusy(true)
    setError(null)
    try {
      await apiLeaveRoom(activeRoomId)
      setSnapshot(null)
      clearRoomQueryParam()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nu s-a putut părăsi camera.',
      )
    } finally {
      setBusy(false)
    }
  }, [activeRoomId])

  const setColor = useCallback(
    async (color: PlayerColor) => {
      if (!activeRoomId) return
      setBusy(true)
      setError(null)
      try {
        const next = await apiSetPlayerColor(activeRoomId, color)
        setSnapshot(next)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Nu s-a putut schimba culoarea.',
        )
      } finally {
        setBusy(false)
      }
    },
    [activeRoomId],
  )

  const setReady = useCallback(
    async (ready: boolean) => {
      if (!activeRoomId) return
      setBusy(true)
      setError(null)
      try {
        const next = await apiSetPlayerReady(activeRoomId, ready)
        setSnapshot(next)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Nu s-a putut actualiza starea Pregătit.',
        )
      } finally {
        setBusy(false)
      }
    },
    [activeRoomId],
  )

  const clearError = useCallback(() => setError(null), [])

  return {
    userId,
    snapshot,
    onlineUserIds: activeRoomId ? onlineUserIds : EMPTY_ONLINE_SET,
    loading,
    busy,
    error,
    clearError,
    createRoom,
    joinRoom,
    leaveRoom,
    setColor,
    setReady,
  }
}
