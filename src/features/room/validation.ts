import { DIAGONAL_PAIRS } from '../../game/index.ts'
import type { Room, RoomPlayer } from './types.ts'

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6
export const MIN_NICKNAME_LENGTH = 2
export const MAX_NICKNAME_LENGTH = 16

const ROOM_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/

export function stripInvisibleChars(raw: string): string {
  let out = ''
  for (const ch of raw) {
    const code = ch.charCodeAt(0)
    const isControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f)
    const isInvisible =
      code === 0x00ad ||
      code === 0x034f ||
      code === 0x061c ||
      code === 0x180e ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2060 && code <= 0x206f) ||
      code === 0xfeff
    if (!isControl && !isInvisible) {
      out += ch
    }
  }
  return out
}

export function normalizeNickname(raw: string): string {
  return stripInvisibleChars(raw).replace(/\s+/g, ' ').trim()
}

export function validateNickname(raw: string): string | null {
  const normalized = normalizeNickname(raw)
  if (normalized.length < MIN_NICKNAME_LENGTH) {
    return `Porecla trebuie să aibă cel puțin ${MIN_NICKNAME_LENGTH} caractere.`
  }
  if (normalized.length > MAX_NICKNAME_LENGTH) {
    return `Porecla poate avea cel mult ${MAX_NICKNAME_LENGTH} caractere.`
  }
  return null
}

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase()
}

export function validateRoomCode(raw: string): string | null {
  const normalized = normalizeRoomCode(raw)
  if (normalized.length !== ROOM_CODE_LENGTH) {
    return `Codul camerei trebuie să aibă exact ${ROOM_CODE_LENGTH} caractere.`
  }
  if (!ROOM_CODE_REGEX.test(normalized)) {
    return 'Codul camerei conține caractere invalide (nu se folosesc O, 0, I, 1).'
  }
  return null
}

export function buildInviteUrl(
  origin: string,
  pathname: string,
  code: string,
): string {
  const normalized = normalizeRoomCode(code)
  const cleanPath = pathname || '/'
  return `${origin}${cleanPath}?room=${encodeURIComponent(normalized)}`
}

export function readRoomCodeFromSearch(search: string): string | null {
  const params = new URLSearchParams(search)
  const raw = params.get('room')
  if (!raw) {
    return null
  }
  const normalized = normalizeRoomCode(raw)
  return validateRoomCode(normalized) === null ? normalized : null
}

export function areColorsDiagonal(
  a: RoomPlayer['color'],
  b: RoomPlayer['color'],
): boolean {
  return DIAGONAL_PAIRS.some(
    ([c1, c2]) => (a === c1 && b === c2) || (a === c2 && b === c1),
  )
}

export function canStartLobbyMatch(
  room: Room,
  players: readonly RoomPlayer[],
): { canStart: boolean; reason: string | null } {
  if (room.status !== 'lobby') {
    return { canStart: false, reason: 'Camera nu este în lobby.' }
  }
  if (players.length < 2) {
    return {
      canStart: false,
      reason: 'Așteaptă încă cel puțin un jucător (minim 2).',
    }
  }
  const notReady = players.filter(
    (player) => player.user_id !== room.host_id && !player.ready,
  )
  if (notReady.length > 0) {
    return {
      canStart: false,
      reason: 'Toți jucătorii trebuie să apese „Pregătit”.',
    }
  }
  if (
    players.length === 2 &&
    !areColorsDiagonal(players[0].color, players[1].color)
  ) {
    return {
      canStart: false,
      reason:
        'În 2 jucători, culorile trebuie să fie pe diagonală (Roșu–Galben sau Verde–Albastru).',
    }
  }
  return { canStart: true, reason: null }
}
