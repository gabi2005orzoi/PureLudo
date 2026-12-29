import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  HOME_PROGRESS,
  applyTimeout,
  createGameState,
  getLegalMoves,
  moveToken,
  rollDice,
} from '../../game/index.ts'
import type {
  ActionResult,
  GameEvent,
  GameState,
  PlayerColor,
  TokenIndex,
} from '../../game/index.ts'
import { DiceButton } from './DiceButton.tsx'
import { LudoBoard } from './LudoBoard.tsx'
import { buildAnimationFrames } from './animation.ts'
import { COLOR_META } from './boardLayout.ts'
import { formatLatestEventMessage } from './formatEvents.ts'

type PresetKey = '2-ry' | '2-gb' | '3' | '4'

const PRESETS: readonly {
  key: PresetKey
  label: string
  colors: readonly PlayerColor[]
}[] = [
  { key: '2-ry', label: '2 jucători (Roșu – Galben)', colors: ['red', 'yellow'] },
  { key: '2-gb', label: '2 jucători (Verde – Albastru)', colors: ['green', 'blue'] },
  { key: '3', label: '3 jucători (Roșu, Verde, Galben)', colors: ['red', 'green', 'yellow'] },
  { key: '4', label: '4 jucători (Toate culorile)', colors: ['red', 'green', 'yellow', 'blue'] },
]

function randomInt(maxExclusive: number): number {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive
  let value: number
  do {
    crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return value % maxExclusive
}

function rollLocalDie(): number {
  return randomInt(6) + 1
}

function startNewMatch(colors: readonly PlayerColor[]): GameState {
  const firstColor = colors[randomInt(colors.length)]
  return createGameState(colors, firstColor)
}

export function LocalGameScreen() {
  const [presetKey, setPresetKey] = useState<PresetKey>('4')
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [displayState, setDisplayState] = useState<GameState | null>(null)
  const [lastEvents, setLastEvents] = useState<GameEvent[]>([])
  const [isAnimating, setIsAnimating] = useState(false)
  const [transitionMs, setTransitionMs] = useState(0)
  const [highlightGlobalIndex, setHighlightGlobalIndex] = useState<number | null>(
    null,
  )
  const [rollKey, setRollKey] = useState(0)

  const timersRef = useRef<number[]>([])

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id)
    }
    timersRef.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const activePreset = useMemo(
    () => PRESETS.find((preset) => preset.key === presetKey) ?? PRESETS[3],
    [presetKey],
  )

  const beginMatch = useCallback(
    (colors: readonly PlayerColor[]) => {
      clearTimers()
      const initial = startNewMatch(colors)
      setGameState(initial)
      setDisplayState(initial)
      setLastEvents([])
      setIsAnimating(false)
      setTransitionMs(0)
      setHighlightGlobalIndex(null)
      setRollKey(0)
    },
    [clearTimers],
  )

  const returnToSetup = useCallback(() => {
    clearTimers()
    setGameState(null)
    setDisplayState(null)
    setLastEvents([])
    setIsAnimating(false)
    setTransitionMs(0)
    setHighlightGlobalIndex(null)
  }, [clearTimers])

  const commitAction = useCallback(
    (prevState: GameState, result: ActionResult) => {
      clearTimers()
      const frames = buildAnimationFrames(prevState, result.state, result.events)

      setGameState(result.state)
      setLastEvents(result.events)

      if (frames.length === 0) {
        setDisplayState(result.state)
        setTransitionMs(0)
        setHighlightGlobalIndex(null)
        setIsAnimating(false)
        return
      }

      setIsAnimating(true)

      let elapsed = 0
      frames.forEach((frame, index) => {
        const timerId = window.setTimeout(() => {
          setTransitionMs(frame.transitionMs)
          setHighlightGlobalIndex(frame.highlightGlobalIndex)
          setDisplayState(frame.state)
        }, elapsed)
        timersRef.current.push(timerId)
        elapsed += frame.durationMs

        if (index === frames.length - 1) {
          const finishId = window.setTimeout(() => {
            setDisplayState(result.state)
            setTransitionMs(0)
            setHighlightGlobalIndex(null)
            setIsAnimating(false)
          }, elapsed)
          timersRef.current.push(finishId)
        }
      })
    },
    [clearTimers],
  )

  const handleRoll = useCallback(() => {
    if (!gameState || isAnimating || gameState.status !== 'playing') {
      return
    }
    if (gameState.phase !== 'awaiting_roll') {
      return
    }
    const dice = rollLocalDie()
    setRollKey((k) => k + 1)
    const result = rollDice(gameState, dice)
    commitAction(gameState, result)
  }, [commitAction, gameState, isAnimating])

  const handleSelectToken = useCallback(
    (tokenIndex: TokenIndex) => {
      if (!gameState || isAnimating || gameState.status !== 'playing') {
        return
      }
      if (gameState.phase !== 'awaiting_move') {
        return
      }
      const result = moveToken(gameState, tokenIndex)
      commitAction(gameState, result)
    },
    [commitAction, gameState, isAnimating],
  )

  const handleTimeout = useCallback(() => {
    if (!gameState || isAnimating || gameState.status !== 'playing') {
      return
    }
    if (gameState.phase === 'awaiting_roll') {
      const dice = rollLocalDie()
      setRollKey((k) => k + 1)
      const result = applyTimeout(gameState, dice)
      commitAction(gameState, result)
      return
    }
    const result = applyTimeout(gameState)
    commitAction(gameState, result)
  }, [commitAction, gameState, isAnimating])

  const legalMoves = useMemo(() => {
    if (!gameState || isAnimating || gameState.phase !== 'awaiting_move') {
      return []
    }
    return getLegalMoves(gameState)
  }, [gameState, isAnimating])

  if (!gameState || !displayState) {
    return (
      <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-5 py-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 grid h-14 w-14 grid-cols-2 gap-1.5 rounded-2xl bg-slate-900 p-2 shadow-lg ring-1 ring-slate-800">
            <span className="rounded-md bg-red-600" />
            <span className="rounded-md bg-emerald-600" />
            <span className="rounded-md bg-blue-600" />
            <span className="rounded-md bg-amber-500" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            PureLudo
          </h1>
          <span className="mt-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-0.5 text-xs font-medium text-amber-200">
            Mod test local (doar dezvoltare)
          </span>
        </div>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl">
          <h2 className="mb-3 text-sm font-semibold text-slate-200">
            Alege numărul de jucători
          </h2>

          <div className="flex flex-col gap-2">
            {PRESETS.map((preset) => {
              const selected = preset.key === presetKey
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setPresetKey(preset.key)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition ${
                    selected
                      ? 'border-slate-300 bg-slate-800 text-white ring-1 ring-slate-400/50'
                      : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/50'
                  }`}
                >
                  <span>{preset.label}</span>
                  <span className="ml-2 flex shrink-0 gap-1">
                    {preset.colors.map((color) => (
                      <span
                        key={color}
                        className={`h-3 w-3 rounded-full ring-1 ring-white/40 ${COLOR_META[color].bgClass}`}
                      />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => beginMatch(activePreset.colors)}
            className="mt-5 min-h-12 w-full cursor-pointer rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white shadow-lg transition hover:bg-emerald-500 active:scale-[0.99]"
          >
            Începe meciul
          </button>
        </section>
      </main>
    )
  }

  const currentMeta = COLOR_META[displayState.currentTurn]
  const canRoll =
    !isAnimating &&
    gameState.status === 'playing' &&
    gameState.phase === 'awaiting_roll'
  const showFinished = !isAnimating && gameState.status === 'finished' && gameState.winner !== null
  const diceLabel = isAnimating
    ? 'Se mută...'
    : gameState.status === 'finished'
      ? 'Meci încheiat'
      : gameState.phase === 'awaiting_move'
        ? 'Alege un pion'
        : 'Aruncă zarul'

  const statusMessage = isAnimating
    ? `Se mută pionul (${COLOR_META[displayState.currentTurn].label})...`
    : formatLatestEventMessage(lastEvents, gameState)

  return (
    <main className="mx-auto flex h-svh max-h-svh w-full max-w-lg flex-col overflow-hidden px-3 py-2 sm:py-3">
      {/* Compact top bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white/70 ${currentMeta.bgClass}`}
          />
          <span className="truncate text-sm font-bold text-white">
            {currentMeta.label}
          </span>
          {displayState.consecutiveSixes > 0 && (
            <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
              6 × {displayState.consecutiveSixes}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {gameState.players.map((player) => {
            const homeCount = player.tokens.filter(
              (progress) => progress === HOME_PROGRESS,
            ).length
            return (
              <span
                key={player.color}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${COLOR_META[player.color].badgeClass}`}
                title={`${COLOR_META[player.color].label}: ${homeCount}/4 acasă`}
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
            onClick={returnToSetup}
            className="ml-1 shrink-0 cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            Meniu
          </button>
        </div>
      </header>

      {/* Square board fitted within remaining viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center py-1">
        <div className="aspect-square max-h-full max-w-full">
          <LudoBoard
            state={displayState}
            legalMoves={legalMoves}
            interactive={!isAnimating && gameState.status === 'playing'}
            onSelectToken={handleSelectToken}
            transitionMs={transitionMs}
            highlightGlobalIndex={highlightGlobalIndex}
          />
        </div>

        {showFinished && gameState.winner && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-slate-950/70 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-5 text-center shadow-2xl">
              <div
                className={`mx-auto mb-3 h-10 w-10 rounded-full ring-4 ring-white/25 ${COLOR_META[gameState.winner].bgClass}`}
              />
              <h2 className="text-xl font-bold text-white">
                {COLOR_META[gameState.winner].label} a câștigat!
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {gameState.winReason === 'last_player_standing'
                  ? 'Ultimul jucător rămas în meci.'
                  : 'Toți cei 4 pioni au ajuns acasă.'}
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => beginMatch(activePreset.colors)}
                  className="min-h-11 w-full cursor-pointer rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
                >
                  Joacă din nou
                </button>
                <button
                  type="button"
                  onClick={returnToSetup}
                  className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  Schimbă jucătorii
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Fixed-height status line to prevent layout shift */}
      <p
        className="flex min-h-8 shrink-0 items-center justify-center truncate px-2 text-center text-xs font-medium text-slate-300 sm:text-sm"
        aria-live="polite"
      >
        {statusMessage}
      </p>

      {/* Bottom thumb-friendly controls */}
      <footer className="flex shrink-0 items-stretch gap-2 pt-1 pb-1">
        <DiceButton
          value={displayState.lastDice}
          color={displayState.currentTurn}
          disabled={!canRoll}
          label={diceLabel}
          rollKey={rollKey}
          onRoll={handleRoll}
        />

        <button
          type="button"
          onClick={handleTimeout}
          disabled={isAnimating || gameState.status !== 'playing'}
          className={`shrink-0 rounded-2xl border px-3.5 text-xs font-semibold transition ${
            isAnimating || gameState.status !== 'playing'
              ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-500'
              : 'cursor-pointer border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white active:scale-[0.98]'
          }`}
          title="Simulează expirarea cronometrului de 30 s"
        >
          Timeout
        </button>
      </footer>
    </main>
  )
}
