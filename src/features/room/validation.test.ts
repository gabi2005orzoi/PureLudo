import { describe, expect, it } from 'vitest'
import type { Room, RoomPlayer } from './types.ts'
import {
  areColorsDiagonal,
  buildInviteUrl,
  canStartLobbyMatch,
  normalizeNickname,
  normalizeRoomCode,
  readRoomCodeFromSearch,
  validateNickname,
  validateRoomCode,
} from './validation.ts'

const baseRoom: Room = {
  id: 'room-1',
  code: 'ABC234',
  host_id: 'host-1',
  status: 'lobby',
  created_at: '2026-12-29T20:00:00.000Z',
}

function makePlayer(
  userId: string,
  color: RoomPlayer['color'],
  ready: boolean,
): RoomPlayer {
  return {
    room_id: baseRoom.id,
    user_id: userId,
    nickname: userId,
    color,
    ready,
    wins: 0,
    joined_at: '2026-12-29T20:00:00.000Z',
    last_seen: '2026-12-29T20:00:00.000Z',
  }
}

describe('validare poreclă', () => {
  it('acceptă 2..16 caractere după trim și respinge restul', () => {
    expect(normalizeNickname('  Ana  ')).toBe('Ana')
    expect(validateNickname('Ana')).toBeNull()
    expect(validateNickname('AB')).toBeNull()
    expect(validateNickname('1234567890123456')).toBeNull()
    expect(validateNickname(' A ')).not.toBeNull()
    expect(validateNickname('12345678901234567')).not.toBeNull()
  })

  it('elimină caracterele invizibile și de control din poreclă', () => {
    expect(normalizeNickname('A\u200Bn\u00ADa\u202E\u0000\n')).toBe('Ana')
    expect(normalizeNickname('Ana   Maria')).toBe('Ana Maria')
    expect(validateNickname('\u200B\u200C\uFEFF')).not.toBeNull()
    expect(validateNickname('A\u200B')).not.toBeNull()
  })
})

describe('validare cod de cameră și link invitație', () => {
  it('normalizează și acceptă coduri valide fără O, 0, I, 1', () => {
    expect(normalizeRoomCode(' ab c 234 ')).toBe('ABC234')
    expect(validateRoomCode('abc234')).toBeNull()
    expect(validateRoomCode('XYZ789')).toBeNull()
  })

  it('respinge lungimi greșite sau caractere interzise (O, 0, I, 1)', () => {
    expect(validateRoomCode('ABC23')).not.toBeNull()
    expect(validateRoomCode('ABC2345')).not.toBeNull()
    expect(validateRoomCode('ABCO23')).not.toBeNull()
    expect(validateRoomCode('ABC023')).not.toBeNull()
    expect(validateRoomCode('ABCI23')).not.toBeNull()
    expect(validateRoomCode('ABC123')).not.toBeNull()
  })

  it('construiește și citește corect linkul de invitație', () => {
    const url = buildInviteUrl('http://192.168.1.10:5173', '/', 'ab c234')
    expect(url).toBe('http://192.168.1.10:5173/?room=ABC234')
    expect(readRoomCodeFromSearch('?room=abc234')).toBe('ABC234')
    expect(readRoomCodeFromSearch('?room=ABCO23')).toBeNull()
    expect(readRoomCodeFromSearch('')).toBeNull()
  })
})

describe('condiții pornire meci în lobby', () => {
  it('verifică perechile diagonale', () => {
    expect(areColorsDiagonal('red', 'yellow')).toBe(true)
    expect(areColorsDiagonal('yellow', 'red')).toBe(true)
    expect(areColorsDiagonal('green', 'blue')).toBe(true)
    expect(areColorsDiagonal('red', 'green')).toBe(false)
  })

  it('validează minim 2 jucători, Pregătit și diagonală în 2', () => {
    expect(
      canStartLobbyMatch(baseRoom, [makePlayer('host-1', 'red', true)]).canStart,
    ).toBe(false)

    expect(
      canStartLobbyMatch(baseRoom, [
        makePlayer('host-1', 'red', true),
        makePlayer('p2', 'yellow', false),
      ]).canStart,
    ).toBe(false)

    expect(
      canStartLobbyMatch(baseRoom, [
        makePlayer('host-1', 'red', true),
        makePlayer('p2', 'green', true),
      ]).canStart,
    ).toBe(false)

    expect(
      canStartLobbyMatch(baseRoom, [
        makePlayer('host-1', 'red', true),
        makePlayer('p2', 'yellow', true),
      ]),
    ).toEqual({ canStart: true, reason: null })

    expect(
      canStartLobbyMatch(baseRoom, [
        makePlayer('host-1', 'red', true),
        makePlayer('p2', 'green', true),
        makePlayer('p3', 'yellow', true),
      ]),
    ).toEqual({ canStart: true, reason: null })
  })
})
