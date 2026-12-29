import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerColor, TokenIndex } from '../../game/index.ts'
import {
  ensureAnonymousSession,
  isSupabaseConfigured,
  supabase,
} from '../../lib/supabase.ts'
import {
  fetchLatestMatchForRoom,
  fetchMatchEventsForVersion,
  moveMatchToken as apiMoveMatchToken,
  rollMatchDice as apiRollMatchDice,
  startMatch as apiStartMatch,
} from './matchApi.ts'
import {
  createRoom as apiCreateRoom,
  fetchCurrentRoomForUser,
  fetchRoomSnapshotById,
  joinRoom as apiJoinRoom,
  leaveRoom as apiLeaveRoom,
  setPlayerColor as apiSetPlayerColor,
  setPlayerReady as apiSetPlayerReady,
} from './roomApi.ts'
import type { MatchRecord, MatchTransition, RoomSnapshot } from './types.ts'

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
  const [match, setMatch] = useState<MatchRecord | null>(null)
  const [pendingTransition, setPendingTransition] =
    useState<MatchTransition | null>(null)
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(
    () => new Set(),
  )
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured)
  const [busy, setBusy] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const refreshTimerRef = useRef<number | null>(null)
  const matchRef = useRef<MatchRecord | null>(null)
  const activeRoomId = snapshot?.room.id ?? null

  useEffect(() => {
    matchRef.current = match
  }, [match])

  const applyServerMatch = useCallback(
    async (nextMatch: MatchRecord | null, allowAnimation: boolean) => {
      if (!nextMatch) {
        matchRef.current = null
        setMatch(null)
        setPendingTransition(null)
        return
      }

      const current = matchRef.current

      if (current && current.id === nextMatch.id) {
        if (nextMatch.version < current.version) {
          return
        }
        if (nextMatch.version === current.version) {
          if (!allowAnimation) {
            setPendingTransition(null)
          }
          return
        }
      }

      const canAnimate =
        allowAnimation &&
        current !== null &&
        current.id === nextMatch.id &&
        nextMatch.version === current.version + 1

      if (canAnimate) {
        const events = await fetchMatchEventsForVersion(
          nextMatch.id,
          nextMatch.version,
        )

        // Guard against a newer state having arrived while fetching events.
        const latest = matchRef.current
        if (
          latest &&
          latest.id === nextMatch.id &&
          latest.version >= nextMatch.version
        ) {
          return
        }

        matchRef.current = nextMatch
        setMatch(nextMatch)
        if (events.length > 0) {
          setPendingTransition({
            prevState: current.state,
            nextMatch,
            events,
          })
        } else {
          // Events missing: jump cleanly to server state without replay.
          setPendingTransition(null)
        }
        return
      }

      // Initial load, reconnect, new match, or skipped version: show server state directly.
      matchRef.current = nextMatch
      setMatch(nextMatch)
      setPendingTransition(null)
    },
    [],
  )

  const refreshRoom = useCallback(
    async (roomId: string, allowMatchAnimation = false) => {
      try {
        const nextSnapshot = await fetchRoomSnapshotById(roomId)
        setSnapshot((current) => {
          if (current && current.room.id !== roomId) {
            return current
          }
          return nextSnapshot
        })

        if (!nextSnapshot) {
          matchRef.current = null
          setMatch(null)
          setPendingTransition(null)
          return
        }

        if (nextSnapshot.room.status === 'lobby') {
          matchRef.current = null
          setMatch(null)
          setPendingTransition(null)
          return
        }

        const nextMatch = await fetchLatestMatchForRoom(roomId)
        await applyServerMatch(nextMatch, allowMatchAnimation)
      } catch {
        // Keep current UI state on transient reconnect error.
      }
    },
    [applyServerMatch],
  )

  const scheduleRefresh = useCallback(
    (roomId: string, allowMatchAnimation = false) => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current)
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null
        void refreshRoom(roomId, allowMatchAnimation)
      }, 80)
    },
    [refreshRoom],
  )

  // Initial anonymous sign-in + automatic rejoin after refresh (no replay of old animations).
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

        if (restored && restored.room.status !== 'lobby') {
          const restoredMatch = await fetchLatestMatchForRoom(restored.room.id)
          if (cancelled) return
          matchRef.current = restoredMatch
          setMatch(restoredMatch)
          setPendingTransition(null)
        }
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

  // Private Realtime channel + Presence for the active room & matches.
  // - Presence/Broadcast use a private channel authenticated via setAuth() and RLS on realtime.messages.
  // - Unfiltered DELETE listeners on rooms/room_players were removed to prevent leaking room_id/user_id;
  //   all room membership changes update rooms.updated_at so remaining members get RLS-enforced UPDATEs.
  useEffect(() => {
    if (!supabase || !activeRoomId || !userId) {
      return
    }

    const client = supabase
    const roomId = activeRoomId
    const currentUserId = userId
    let cancelled = false
    let channel: ReturnType<typeof client.channel> | null = null

    async function subscribe() {
      await client.realtime.setAuth()
      if (cancelled) {
        return
      }

      const nextChannel = client.channel(`room:${roomId}`, {
        config: {
          private: true,
          presence: {
            key: currentUserId,
          },
        },
      })
      channel = nextChannel

      const syncPresence = () => {
        const state = nextChannel.presenceState()
        setOnlineUserIds(new Set<string>(Object.keys(state)))
      }

      nextChannel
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
          () => scheduleRefresh(roomId, false),
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'room_players',
            filter: `room_id=eq.${roomId}`,
          },
          () => scheduleRefresh(roomId, false),
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'room_players',
            filter: `room_id=eq.${roomId}`,
          },
          () => scheduleRefresh(roomId, false),
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'matches',
            filter: `room_id=eq.${roomId}`,
          },
          () => scheduleRefresh(roomId, false),
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'matches',
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            const incoming = payload.new as MatchRecord | undefined
            if (
              incoming &&
              incoming.id &&
              typeof incoming.version === 'number'
            ) {
              void applyServerMatch(incoming, true)
            } else {
              scheduleRefresh(roomId, true)
            }
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            void nextChannel.track({ user_id: userId })
            // Reconnect always reloads full server state without replaying old animations.
            scheduleRefresh(roomId, false)
          }
        })
    }

    void subscribe()

    const handleOnlineOrVisible = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh(roomId, false)
      }
    }

    window.addEventListener('online', handleOnlineOrVisible)
    document.addEventListener('visibilitychange', handleOnlineOrVisible)

    return () => {
      cancelled = true
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current)
        refreshTimerRef.current = null
      }
      window.removeEventListener('online', handleOnlineOrVisible)
      document.removeEventListener('visibilitychange', handleOnlineOrVisible)
      if (channel) {
        void client.removeChannel(channel)
      }
    }
  }, [activeRoomId, applyServerMatch, scheduleRefresh, userId])

  const createRoom = useCallback(async (nickname: string) => {
    setBusy(true)
    setError(null)
    try {
      const next = await apiCreateRoom(nickname)
      setSnapshot(next)
      matchRef.current = null
      setMatch(null)
      setPendingTransition(null)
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
      if (next.room.status !== 'lobby') {
        const currentMatch = await fetchLatestMatchForRoom(next.room.id)
        matchRef.current = currentMatch
        setMatch(currentMatch)
      } else {
        matchRef.current = null
        setMatch(null)
      }
      setPendingTransition(null)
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
      matchRef.current = null
      setMatch(null)
      setPendingTransition(null)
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

  const startMatch = useCallback(async () => {
    if (!activeRoomId) return
    setBusy(true)
    setError(null)
    try {
      const nextMatch = await apiStartMatch(activeRoomId)
      matchRef.current = nextMatch
      setMatch(nextMatch)
      setPendingTransition(null)
      setSnapshot((current) =>
        current && current.room.id === activeRoomId
          ? { ...current, room: { ...current.room, status: 'playing' } }
          : current,
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nu s-a putut porni meciul.',
      )
      void refreshRoom(activeRoomId, false)
    } finally {
      setBusy(false)
    }
  }, [activeRoomId, refreshRoom])

  const rollDice = useCallback(async () => {
    const current = matchRef.current
    if (!current || !activeRoomId) return
    setBusy(true)
    setError(null)
    try {
      const prevState = current.state
      const res = await apiRollMatchDice(current.id)
      matchRef.current = res.match
      setMatch(res.match)
      setPendingTransition({
        prevState,
        nextMatch: res.match,
        events: res.events,
      })
      if (res.match.status === 'finished') {
        void refreshRoom(activeRoomId, false)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nu s-a putut arunca zarul.',
      )
      void refreshRoom(activeRoomId, false)
    } finally {
      setBusy(false)
    }
  }, [activeRoomId, refreshRoom])

  const moveToken = useCallback(
    async (tokenIndex: TokenIndex) => {
      const current = matchRef.current
      if (!current || !activeRoomId) return
      setBusy(true)
      setError(null)
      try {
        const prevState = current.state
        const res = await apiMoveMatchToken(current.id, tokenIndex)
        matchRef.current = res.match
        setMatch(res.match)
        setPendingTransition({
          prevState,
          nextMatch: res.match,
          events: res.events,
        })
        if (res.match.status === 'finished') {
          void refreshRoom(activeRoomId, false)
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Nu s-a putut muta pionul.',
        )
        void refreshRoom(activeRoomId, false)
      } finally {
        setBusy(false)
      }
    },
    [activeRoomId, refreshRoom],
  )

  const acknowledgeTransition = useCallback(() => {
    setPendingTransition(null)
  }, [])

  const clearError = useCallback(() => setError(null), [])

  return {
    userId,
    snapshot,
    match,
    pendingTransition,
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
    startMatch,
    rollDice,
    moveToken,
    acknowledgeTransition,
  }
}
