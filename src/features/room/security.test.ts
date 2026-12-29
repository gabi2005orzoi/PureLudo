import { describe, expect, it, vi } from 'vitest'
import { createGameState } from '../../game/index.ts'
import { executeLeaveRoom } from '../../../supabase/functions/_shared/leaveRoomHandler.ts'
import type { MatchRow } from '../../../supabase/functions/_shared/match.ts'
import {
  mapRpcError,
  normalizeNickname as serverNormalizeNickname,
} from '../../../supabase/functions/_shared/validation.ts'

describe('securitate: problema 1 (IDOR în leave_room)', () => {
  it('respinge cu 403 un non-membru și nu returnează niciodată snapshot-ul camerei', async () => {
    const result = await executeLeaveRoom({
      userId: 'attacker-id',
      roomId: 'room-victim',
      findActiveMatch: async () => ({ data: null, error: null }),
      callLeaveMatchAndRoom: vi.fn(),
      callLeaveRoom: async () => ({
        data: null,
        error: { code: '42501', message: 'Nu faci parte din această cameră.' },
      }),
      computeDeadline: () => '2026-12-29T22:00:00.000Z',
    })

    expect(result).toEqual({
      ok: false,
      status: 403,
      error: 'Nu faci parte din această cameră.',
    })
    expect('data' in result).toBe(false)
  })

  it('elimină orice câmp snapshot chiar și la ieșirea legitimă a unui membru', async () => {
    const result = await executeLeaveRoom({
      userId: 'member-1',
      roomId: 'room-1',
      findActiveMatch: async () => ({ data: null, error: null }),
      callLeaveMatchAndRoom: vi.fn(),
      callLeaveRoom: async () => ({
        data: {
          deleted: false,
          // Simulate an older payload shape with extra fields
          snapshot: { room: { code: 'SECRET' } },
        } as { deleted?: boolean },
        error: null,
      }),
      computeDeadline: () => '2026-12-29T22:00:00.000Z',
    })

    expect(result).toEqual({
      ok: true,
      data: { deleted: false },
    })
    if (result.ok) {
      expect(Object.keys(result.data)).toEqual(['deleted'])
    }
  })
})

describe('securitate: problema 2 (race condition leave_room vs start_match)', () => {
  it('reîncearcă și încheie corect meciul când start_match pornește între lookup și lock', async () => {
    const activeMatch: MatchRow = {
      id: 'match-1',
      room_id: 'room-1',
      status: 'playing',
      state: createGameState(['red', 'yellow'], 'red'),
      seats: {
        red: { user_id: 'u1', nickname: 'Ana' },
        yellow: { user_id: 'u2', nickname: 'Bogdan' },
      },
      turn_user_id: 'u1',
      version: 0,
      deadline: '2026-12-29T22:00:00.000Z',
      winner_id: null,
      created_at: '2026-12-29T21:59:00.000Z',
    }

    const findActiveMatch = vi
      .fn()
      // Attempt 1: match hasn't committed yet when Edge Function checks.
      .mockResolvedValueOnce({ data: null, error: null })
      // Attempt 2: after rpc_leave_room returned 40001, retry sees the newly started match.
      .mockResolvedValueOnce({ data: activeMatch, error: null })

    const callLeaveRoom = vi.fn().mockResolvedValueOnce({
      data: null,
      error: {
        code: '40001',
        message: 'Meciul a pornit între timp. Încearcă din nou.',
      },
    })

    const callLeaveMatchAndRoom = vi.fn().mockResolvedValueOnce({
      data: { deleted: false },
      error: null,
    })

    const result = await executeLeaveRoom({
      userId: 'u1',
      roomId: 'room-1',
      findActiveMatch,
      callLeaveMatchAndRoom,
      callLeaveRoom,
      computeDeadline: () => '2026-12-29T22:00:30.000Z',
    })

    expect(result).toEqual({ ok: true, data: { deleted: false } })
    expect(findActiveMatch).toHaveBeenCalledTimes(2)
    expect(callLeaveRoom).toHaveBeenCalledTimes(1)
    expect(callLeaveMatchAndRoom).toHaveBeenCalledTimes(1)

    const matchParams = callLeaveMatchAndRoom.mock.calls[0][0]
    expect(matchParams.p_next_status).toBe('finished')
    expect(matchParams.p_winner_id).toBe('u2')
    expect(matchParams.p_next_turn_user_id).toBeNull()
    expect(matchParams.p_events).toContainEqual({
      type: 'player_left',
      color: 'red',
    })
    expect(matchParams.p_events).toContainEqual({
      type: 'match_finished',
      winner: 'yellow',
      reason: 'last_player_standing',
    })
  })
})

describe('securitate: server validation și rate limit', () => {
  it('curăță caracterele invizibile și de control pe server', () => {
    expect(serverNormalizeNickname('A\u200Bn\u200Ca\u202E\u0007')).toBe('Ana')
    expect(serverNormalizeNickname('\u200B\uFEFF\u00AD')).toBeNull()
    expect(serverNormalizeNickname('A\u200B')).toBeNull()
    expect(serverNormalizeNickname('  Ana   Maria  ')).toBe('Ana Maria')
  })

  it('mapează eroarea de rate-limit P0429 la HTTP 429', () => {
    expect(mapRpcError({ code: 'P0429', message: 'Prea multe încercări.' })).toEqual({
      status: 429,
      message: 'Prea multe încercări.',
    })
  })
})
