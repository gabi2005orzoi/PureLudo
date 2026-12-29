import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HOME_PROGRESS, getLegalMoves } from '../../game/index.ts'
import type {
  GameEvent,
  GameState,
  PlayerColor,
  TokenIndex,
} from '../../game/index.ts'
import type { MatchRecord, MatchTransition, RoomSnapshot } from '../room/types.ts'
import { DiceButton } from './DiceButton.tsx'
import { LudoBoard } from './LudoBoard.tsx'
import { buildAnimationFrames } from './animation.ts'
import { COLOR_META } from './boardLayout.ts'
import { formatLatestEventMessage } from './formatEvents.ts'

type OnlineGameScreenProps = {
  userId: string
  snapshot: RoomSnapshot
  match: MatchRecord
  pendingTransition: MatchTransition | null
  busy: boolean
  error: string | null
  onRoll: () => Promise<void>
  onMoveToken: (tokenIndex: TokenIndex) => Promise<void>
  onLeaveRoom: () => Promise<void>
  onAcknowledgeTransition: () => void
}

type ActiveAnimFrame = {
  versionKey: string
  state: GameState
  transitionMs: number
  highlightGlobalIndex: number | null
}

type EventsSnapshot = {
  versionKey: string
  events: GameEvent[]
}

export function OnlineGameScreen({
  userId,
  snapshot,
  match,
  pendingTransition,
  busy,
  error,
  onRoll,
  onMoveToken,
  onLeaveRoom,
  onAcknowledgeTransition,
}: OnlineGameScreenProps) {
  const [animFrame, setAnimFrame] = useState<ActiveAnimFrame | null>(null)
  const [eventsSnapshot, setEventsSnapshot] = useState<EventsSnapshot | null>(
    null,
  )
  const [confirmLeave, setConfirmLeave] = useState(false)

  const timersRef = useRef<number[]>([])
  const animatedVersionRef = useRef<string>(`${match.id}:${match.version}`)

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id)
    }
    timersRef.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const versionKey = `${match.id}:${match.version}`

  // Play pending transition frames step-by-step strictly via timer callbacks.
  // If pendingTransition is null (refresh, reconnect, missing events, version jump),
  // render match.state directly without replaying old animations.
  useEffect(() => {
    if (
      !pendingTransition ||
      pendingTransition.nextMatch.id !== match.id ||
      pendingTransition.nextMatch.version !== match.version ||
      animatedVersionRef.current === versionKey
    ) {
      if (!pendingTransition && animatedVersionRef.current !== versionKey) {
        animatedVersionRef.current = versionKey
        clearTimers()
      }
      return
    }

    animatedVersionRef.current = versionKey
    clearTimers()

    const frames = buildAnimationFrames(
      pendingTransition.prevState,
      pendingTransition.nextMatch.state,
      pendingTransition.events,
    )
    const transitionEvents = pendingTransition.events

    if (frames.length === 0) {
      const doneId = window.setTimeout(() => {
        setEventsSnapshot({ versionKey, events: transitionEvents })
        setAnimFrame(null)
        onAcknowledgeTransition()
      }, 0)
      timersRef.current.push(doneId)
      return
    }

    let elapsed = 0
    frames.forEach((frame, index) => {
      const timerId = window.setTimeout(() => {
        setEventsSnapshot({ versionKey, events: transitionEvents })
        setAnimFrame({
          versionKey,
          state: frame.state,
          transitionMs: frame.transitionMs,
          highlightGlobalIndex: frame.highlightGlobalIndex,
        })
      }, elapsed)
      timersRef.current.push(timerId)
      elapsed += frame.durationMs

      if (index === frames.length - 1) {
        const finishId = window.setTimeout(() => {
          setAnimFrame(null)
          onAcknowledgeTransition()
        }, elapsed)
        timersRef.current.push(finishId)
      }
    })
  }, [clearTimers, match, onAcknowledgeTransition, pendingTransition, versionKey])

  const matchesCurrentPending =
    pendingTransition !== null &&
    pendingTransition.nextMatch.id === match.id &&
    pendingTransition.nextMatch.version === match.version
  const pendingHasMove =
    matchesCurrentPending &&
    pendingTransition.events.some((e) => e.type === 'token_moved')

  const showingActiveFrame =
    animFrame !== null && animFrame.versionKey === versionKey
  const isAnimating = showingActiveFrame || pendingHasMove
  const displayState = showingActiveFrame
    ? animFrame.state
    : pendingHasMove
      ? pendingTransition.prevState
      : match.state
  const transitionMs = showingActiveFrame ? animFrame.transitionMs : 0
  const highlightGlobalIndex = showingActiveFrame
    ? animFrame.highlightGlobalIndex
    : null
  const lastEvents: readonly GameEvent[] =
    eventsSnapshot && eventsSnapshot.versionKey === versionKey
      ? eventsSnapshot.events
      : matchesCurrentPending
        ? pendingTransition.events
        : []

  const nameByColor = useMemo(() => {
    const map: Partial<Record<PlayerColor, string>> = {}
    for (const [color, seat] of Object.entries(match.seats)) {
      if (seat?.nickname) {
        map[color as PlayerColor] = seat.nickname
      }
    }
    return map
  }, [match.seats])

  const mySeatColor = useMemo(() => {
    for (const [color, seat] of Object.entries(match.seats)) {
      if (seat?.user_id === userId) {
        return color as PlayerColor
      }
    }
    return null
  }, [match.seats, userId])

  const isSpectator = mySeatColor === null
  const isMyTurn =
    match.status === 'playing' && match.turn_user_id === userId

  // Used strictly for highlighting selectable tokens; server validates every move.
  const legalMoves = useMemo(() => {
    if (
      !isMyTurn ||
      busy ||
      isAnimating ||
      match.state.phase !== 'awaiting_move'
    ) {
      return []
    }
    return getLegalMoves(match.state)
  }, [busy, isAnimating, isMyTurn, match.state])

  const currentMeta = COLOR_META[displayState.currentTurn]
  const currentName = nameByColor[displayState.currentTurn] ?? currentMeta.label
  const canRoll =
    isMyTurn &&
    !busy &&
    !isAnimating &&
    match.status === 'playing' &&
    match.state.phase === 'awaiting_roll'

  const showFinished =
    !isAnimating && match.status === 'finished' && match.state.winner !== null

  const diceLabel = isAnimating
    ? 'Se mută...'
    : match.status === 'finished'
      ? 'Meci încheiat'
      : busy
        ? 'Se trimite...'
        : !isMyTurn
          ? `Rândul lui ${currentName}`
          : match.state.phase === 'awaiting_move'
            ? 'Alege un pion'
            : 'Aruncă zarul'

  const statusMessage = isAnimating
    ? `Se mută pionul (${currentName})...`
    : formatLatestEventMessage(lastEvents, match.state, nameByColor)

  const rollKey = lastEvents.some((e) => e.type === 'dice_rolled')
    ? match.version
    : 0

  const handleLeaveClick = () => {
    if (match.status === 'playing' && !isSpectator && !confirmLeave) {
      setConfirmLeave(true)
      return
    }
    setConfirmLeave(false)
    void onLeaveRoom()
  }

  const winnerName =
    match.state.winner !== null
      ? nameByColor[match.state.winner] ?? COLOR_META[match.state.winner].label
      : null

  const sortedScoreboard = useMemo(
    () =>
      [...snapshot.players].sort(
        (a, b) => b.wins - a.wins || a.joined_at.localeCompare(b.joined_at),
      ),
    [snapshot.players],
  )

  return (
    <main className="mx-auto flex h-svh max-h-svh w-full max-w-lg flex-col overflow-hidden px-3 py-2 sm:py-3">
      {/* Compact top bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 pb-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white/70 ${currentMeta.bgClass}`}
          />
          <span className="truncate text-sm font-bold text-white">
            {currentName}
          </span>
          {displayState.consecutiveSixes > 0 && (
            <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
              6 × {displayState.consecutiveSixes}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {match.state.players.map((player) => {
            const homeCount = player.tokens.filter(
              (progress) => progress === HOME_PROGRESS,
            ).length
            const label = nameByColor[player.color] ?? COLOR_META[player.color].label
            return (
              <span
                key={player.color}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  player.active
                    ? COLOR_META[player.color].badgeClass
                    : 'border-slate-800 bg-slate-900/60 text-slate-500 line-through'
                }`}
                title={`${label}: ${homeCount}/4 acasă`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${COLOR_META[player.color].bgClass}`}
                />
                {homeCount}
              </span>
            )
          })}

          <button
            type="button"
            onClick={handleLeaveClick}
            disabled={busy}
            className="ml-1 shrink-0 cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            Ieși
          </button>
        </div>
      </header>

      {/* Inline leave confirmation for active participants */}
      {confirmLeave && (
        <div className="mb-1.5 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
          <span>Ieși din meci? Pionii tăi vor fi retrași.</span>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmLeave(false)}
              className="cursor-pointer rounded-lg border border-slate-600 bg-slate-900 px-2 py-1 font-medium text-slate-200"
            >
              Nu
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmLeave(false)
                void onLeaveRoom()
              }}
              className="cursor-pointer rounded-lg bg-rose-600 px-2 py-1 font-semibold text-white"
            >
              Da, ies
            </button>
          </div>
        </div>
      )}

      {/* Spectator banner */}
      {isSpectator && (
        <div className="mb-1.5 shrink-0 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-center text-xs font-medium text-sky-200">
          Urmărești meciul — vei juca în următorul.
        </div>
      )}

      {/* Square board */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center py-1">
        <div className="aspect-square max-h-full max-w-full">
          <LudoBoard
            state={displayState}
            legalMoves={legalMoves}
            interactive={
              isMyTurn && !busy && !isAnimating && match.status === 'playing'
            }
            onSelectToken={(tokenIndex) => void onMoveToken(tokenIndex)}
            transitionMs={transitionMs}
            highlightGlobalIndex={highlightGlobalIndex}
          />
        </div>

        {showFinished && match.state.winner && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-slate-950/75 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-5 text-center shadow-2xl">
              <div
                className={`mx-auto mb-3 h-10 w-10 rounded-full ring-4 ring-white/25 ${COLOR_META[match.state.winner].bgClass}`}
              />
              <h2 className="text-xl font-bold text-white">
                {winnerName} a câștigat!
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {match.state.winReason === 'last_player_standing'
                  ? 'Ultimul jucător rămas în meci.'
                  : 'Toți cei 4 pioni au ajuns acasă.'}
              </p>

              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left">
                <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Scor cameră
                </p>
                <ul className="space-y-1.5">
                  {sortedScoreboard.map((player) => (
                    <li
                      key={player.user_id}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="flex items-center gap-2 text-slate-200">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${COLOR_META[player.color].bgClass}`}
                        />
                        {player.nickname}
                      </span>
                      <span className="font-mono font-semibold text-white">
                        {player.wins}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => void onLeaveRoom()}
                disabled={busy}
                className="mt-4 min-h-11 w-full cursor-pointer rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-slate-600 transition hover:bg-slate-700 disabled:opacity-50"
              >
                Părăsește camera
              </button>
              <p className="mt-2 text-[11px] text-slate-500">
                „Încă un meci” și cronometrul de 30 s vin în Etapa 6.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Server error or status message */}
      {error ? (
        <p
          role="alert"
          className="flex min-h-8 shrink-0 items-center justify-center truncate px-2 text-center text-xs font-medium text-rose-300"
        >
          {error}
        </p>
      ) : (
        <p
          className="flex min-h-8 shrink-0 items-center justify-center truncate px-2 text-center text-xs font-medium text-slate-300 sm:text-sm"
          aria-live="polite"
        >
          {statusMessage}
        </p>
      )}

      {/* Bottom thumb-friendly dice button */}
      <footer className="flex shrink-0 items-stretch gap-2 pt-1 pb-1">
        <DiceButton
          value={displayState.lastDice}
          color={displayState.currentTurn}
          disabled={!canRoll}
          label={diceLabel}
          rollKey={rollKey}
          onRoll={() => void onRoll()}
        />
      </footer>
    </main>
  )
}
