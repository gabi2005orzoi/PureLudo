import type { GameEvent, GameState, PlayerColor } from '../../game/index.ts'
import { COLOR_META } from './boardLayout.ts'

function resolveName(
  color: PlayerColor,
  nameByColor?: Partial<Record<PlayerColor, string>>,
): string {
  return nameByColor?.[color] || COLOR_META[color].label
}

export function formatLatestEventMessage(
  events: readonly GameEvent[],
  state: GameState,
  nameByColor?: Partial<Record<PlayerColor, string>>,
): string {
  const finished = events.find((e) => e.type === 'match_finished')
  if (finished) {
    const winnerName = resolveName(finished.winner, nameByColor)
    return finished.reason === 'last_player_standing'
      ? `${winnerName} a câștigat (ultimul jucător rămas)!`
      : `${winnerName} a câștigat meciul!`
  }

  const left = events.find((e) => e.type === 'player_left')
  if (left) {
    return `${resolveName(left.color, nameByColor)} a părăsit meciul.`
  }

  const thirdSix = events.find((e) => e.type === 'third_six_forfeited')
  if (thirdSix) {
    return `${resolveName(thirdSix.color, nameByColor)}: al treilea 6 consecutiv anulat — rândul trece.`
  }

  const captures = events.filter((e) => e.type === 'token_captured')
  if (captures.length > 0) {
    const byName = resolveName(captures[0].byColor, nameByColor)
    const victims = captures
      .map((c) => resolveName(c.capturedColor, nameByColor))
      .join(' și ')
    return `${byName} a capturat pionul ${victims}! Mai aruncă o dată.`
  }

  const moved = events.find((e) => e.type === 'token_moved')
  if (moved && moved.to === 56) {
    return `${resolveName(moved.color, nameByColor)} a dus un pion acasă! Mai aruncă o dată.`
  }

  const noMoves = events.find((e) => e.type === 'no_moves')
  if (noMoves) {
    const name = resolveName(noMoves.color, nameByColor)
    return noMoves.keepsTurn
      ? `${name} a dat 6 fără mutări — mai aruncă o dată.`
      : `${name} a dat ${noMoves.dice} — fără mutări posibile.`
  }

  if (state.status === 'finished' && state.winner) {
    return `${resolveName(state.winner, nameByColor)} a câștigat meciul!`
  }

  const currentName = resolveName(state.currentTurn, nameByColor)

  if (state.phase === 'awaiting_move' && state.lastDice !== null) {
    return `${currentName} a dat ${state.lastDice} — alege un pion.`
  }

  if (moved && moved.dice === 6) {
    return `${resolveName(moved.color, nameByColor)} a dat 6 — mai aruncă o dată.`
  }

  if (moved && moved.auto) {
    return `${resolveName(moved.color, nameByColor)} a mutat automat. Rândul: ${currentName}.`
  }

  return `Rândul lui ${currentName}. Aruncă zarul.`
}
