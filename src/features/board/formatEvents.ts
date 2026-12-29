import type { GameEvent, GameState } from '../../game/index.ts'
import { COLOR_META } from './boardLayout.ts'

export function formatLatestEventMessage(
  events: readonly GameEvent[],
  state: GameState,
): string {
  const finished = events.find((e) => e.type === 'match_finished')
  if (finished) {
    const winnerName = COLOR_META[finished.winner].label
    return finished.reason === 'last_player_standing'
      ? `${winnerName} a câștigat (ultimul jucător rămas)!`
      : `${winnerName} a câștigat meciul!`
  }

  const thirdSix = events.find((e) => e.type === 'third_six_forfeited')
  if (thirdSix) {
    return `${COLOR_META[thirdSix.color].label}: al treilea 6 consecutiv anulat — rândul trece.`
  }

  const captures = events.filter((e) => e.type === 'token_captured')
  if (captures.length > 0) {
    const byName = COLOR_META[captures[0].byColor].label
    const victims = captures
      .map((c) => COLOR_META[c.capturedColor].label)
      .join(' și ')
    return `${byName} a capturat pionul ${victims}! Mai aruncă o dată.`
  }

  const moved = events.find((e) => e.type === 'token_moved')
  if (moved && moved.to === 56) {
    return `${COLOR_META[moved.color].label} a dus un pion acasă! Mai aruncă o dată.`
  }

  const noMoves = events.find((e) => e.type === 'no_moves')
  if (noMoves) {
    const name = COLOR_META[noMoves.color].label
    return noMoves.keepsTurn
      ? `${name} a dat 6 fără mutări — mai aruncă o dată.`
      : `${name} a dat ${noMoves.dice} — fără mutări posibile.`
  }

  if (state.status === 'finished' && state.winner) {
    return `${COLOR_META[state.winner].label} a câștigat meciul!`
  }

  const currentName = COLOR_META[state.currentTurn].label

  if (state.phase === 'awaiting_move' && state.lastDice !== null) {
    return `${currentName} a dat ${state.lastDice} — alege un pion.`
  }

  if (moved && moved.dice === 6) {
    return `${COLOR_META[moved.color].label} a dat 6 — mai aruncă o dată.`
  }

  if (moved && moved.auto) {
    return `${COLOR_META[moved.color].label} a mutat automat. Rândul: ${currentName}.`
  }

  return `Rândul jucătorului ${currentName}. Aruncă zarul.`
}
