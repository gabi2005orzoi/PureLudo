import { useState } from 'react'
import { PLAYER_ORDER } from '../../game/index.ts'
import type { PlayerColor } from '../../game/index.ts'
import { COLOR_META } from '../board/boardLayout.ts'
import { copyTextToClipboard } from './clipboard.ts'
import type { RoomSnapshot } from './types.ts'
import { buildInviteUrl, canStartLobbyMatch } from './validation.ts'

type LobbyScreenProps = {
  userId: string
  snapshot: RoomSnapshot
  onlineUserIds: Set<string>
  busy: boolean
  error: string | null
  onSetColor: (color: PlayerColor) => Promise<void>
  onSetReady: (ready: boolean) => Promise<void>
  onStartMatch: () => Promise<void>
  onLeaveRoom: () => Promise<void>
}

export function LobbyScreen({
  userId,
  snapshot,
  onlineUserIds,
  busy,
  error,
  onSetColor,
  onSetReady,
  onStartMatch,
  onLeaveRoom,
}: LobbyScreenProps) {
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)

  const { room, players } = snapshot
  const me = players.find((player) => player.user_id === userId)
  const isHost = room.host_id === userId
  const takenColors = new Map(
    players.map((player) => [player.color, player.user_id]),
  )

  const startStatus = canStartLobbyMatch(room, players)

  const handleCopy = async (field: 'code' | 'link') => {
    setCopyFailed(false)
    const text =
      field === 'code'
        ? room.code
        : buildInviteUrl(
            window.location.origin,
            window.location.pathname,
            room.code,
          )
    const ok = await copyTextToClipboard(text)
    if (ok) {
      setCopiedField(field)
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current))
      }, 2000)
    } else {
      setCopyFailed(true)
    }
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col px-4 py-6">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Lobby PureLudo
          </h1>
          <p className="text-xs text-slate-400">
            {players.length}/4 persoane în cameră
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          disabled={busy}
          className="min-h-10 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
        >
          Părăsește
        </button>
      </header>

      {/* Room code card with HTTP-safe copy fallback */}
      <section className="mb-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-center shadow-lg">
        <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Cod de cameră
        </p>
        <p className="mt-1 select-all font-mono text-3xl font-bold tracking-[0.25em] text-white">
          {room.code}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy('code')}
            className="min-h-10 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 active:scale-[0.98]"
          >
            {copiedField === 'code' ? 'Cod copiat!' : 'Copiază codul'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('link')}
            className="min-h-10 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 active:scale-[0.98]"
          >
            {copiedField === 'link' ? 'Link copiat!' : 'Copiază link'}
          </button>
        </div>

        {copyFailed && (
          <p className="mt-2 text-xs text-amber-300">
            Copierea automată nu a funcționat. Selectează și copiază codul manual.
          </p>
        )}
      </section>

      {/* Players list */}
      <section className="mb-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
        <h2 className="mb-3 text-xs font-semibold tracking-wide text-slate-300 uppercase">
          Jucători
        </h2>

        <ul className="space-y-2">
          {players.map((player) => {
            const meta = COLOR_META[player.color]
            const isOnline =
              player.user_id === userId || onlineUserIds.has(player.user_id)
            const isPlayerHost = player.user_id === room.host_id
            const isReady = isPlayerHost || player.ready

            return (
              <li
                key={player.user_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`h-4 w-4 shrink-0 rounded-full ring-2 ring-white/40 ${meta.bgClass}`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-white">
                        {player.nickname}
                      </span>
                      {player.user_id === userId && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                          Tu
                        </span>
                      )}
                      {isPlayerHost && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          Gazdă
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                        {isOnline ? 'Online' : 'Deconectat'}
                      </span>
                      {player.wins > 0 && <span>· {player.wins} victorii</span>}
                    </div>
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isReady
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-slate-800 text-slate-400'
                  }`}
                >
                  {isReady ? 'Pregătit' : 'Așteaptă'}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Color selector */}
      {room.status === 'lobby' && me && (
        <section className="mb-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
          <h2 className="mb-3 text-xs font-semibold tracking-wide text-slate-300 uppercase">
            Culoarea ta
          </h2>

          <div className="grid grid-cols-4 gap-2">
            {PLAYER_ORDER.map((color) => {
              const meta = COLOR_META[color]
              const ownerId = takenColors.get(color)
              const isMine = ownerId === userId
              const isTakenByOther = Boolean(ownerId && !isMine)

              return (
                <button
                  key={color}
                  type="button"
                  disabled={busy || isMine || isTakenByOther}
                  onClick={() => void onSetColor(color)}
                  className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                    isMine
                      ? 'border-white bg-slate-800 text-white ring-1 ring-white/50'
                      : isTakenByOther
                        ? 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-600 opacity-50'
                        : 'cursor-pointer border-slate-700 bg-slate-950/70 text-slate-200 hover:border-slate-500 hover:bg-slate-800'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full ring-1 ring-white/40 ${meta.bgClass}`}
                  />
                  <span>{meta.label}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200"
        >
          {error}
        </p>
      )}

      {/* Action footer */}
      <footer className="mt-auto space-y-2 pt-2">
        {isHost ? (
          <>
            <button
              type="button"
              disabled={busy || !startStatus.canStart}
              onClick={() => void onStartMatch()}
              className={`min-h-12 w-full rounded-xl px-4 py-3 text-base font-semibold transition ${
                startStatus.canStart && !busy
                  ? 'cursor-pointer bg-emerald-600 text-white shadow-lg hover:bg-emerald-500 active:scale-[0.99]'
                  : 'cursor-not-allowed bg-slate-800 text-slate-400 ring-1 ring-slate-700'
              }`}
            >
              {busy ? 'Se pornește...' : 'Pornește meciul'}
            </button>
            {startStatus.reason && (
              <p className="text-center text-xs text-slate-400">
                {startStatus.reason}
              </p>
            )}
          </>
        ) : (
          me && (
            <button
              type="button"
              disabled={busy || room.status !== 'lobby'}
              onClick={() => void onSetReady(!me.ready)}
              className={`min-h-12 w-full cursor-pointer rounded-xl px-4 py-3 text-base font-semibold text-white shadow-lg transition active:scale-[0.99] disabled:opacity-50 ${
                me.ready
                  ? 'border border-slate-600 bg-slate-800 hover:bg-slate-700'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {me.ready ? 'Anulează pregătirea' : 'Pregătit'}
            </button>
          )
        )}
      </footer>
    </main>
  )
}
