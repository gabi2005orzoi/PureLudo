import { useState } from 'react'
import { isSupabaseConfigured } from '../../lib/supabase.ts'
import {
  MAX_NICKNAME_LENGTH,
  ROOM_CODE_LENGTH,
  normalizeNickname,
  normalizeRoomCode,
  readRoomCodeFromSearch,
  validateNickname,
  validateRoomCode,
} from './validation.ts'

const NICKNAME_STORAGE_KEY = 'pureludo_nickname'

function loadSavedNickname(): string {
  try {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveNickname(value: string): void {
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, value)
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

type StartScreenProps = {
  busy: boolean
  error: string | null
  onClearError: () => void
  onCreateRoom: (nickname: string) => Promise<void>
  onJoinRoom: (code: string, nickname: string) => Promise<void>
  onOpenLocalDev?: () => void
}

export function StartScreen({
  busy,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onOpenLocalDev,
}: StartScreenProps) {
  const [nickname, setNickname] = useState<string>(loadSavedNickname)
  const [roomCode, setRoomCode] = useState<string>(
    () => readRoomCodeFromSearch(window.location.search) ?? '',
  )
  const [localError, setLocalError] = useState<string | null>(null)

  const displayError = localError ?? error

  const handleCreate = async () => {
    setLocalError(null)
    onClearError()
    const nicknameError = validateNickname(nickname)
    if (nicknameError) {
      setLocalError(nicknameError)
      return
    }
    const cleanNickname = normalizeNickname(nickname)
    saveNickname(cleanNickname)
    await onCreateRoom(cleanNickname)
  }

  const handleJoin = async (event: React.FormEvent) => {
    event.preventDefault()
    setLocalError(null)
    onClearError()
    const nicknameError = validateNickname(nickname)
    if (nicknameError) {
      setLocalError(nicknameError)
      return
    }
    const codeError = validateRoomCode(roomCode)
    if (codeError) {
      setLocalError(codeError)
      return
    }
    const cleanNickname = normalizeNickname(nickname)
    saveNickname(cleanNickname)
    await onJoinRoom(normalizeRoomCode(roomCode), cleanNickname)
  }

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
        <p className="mt-1.5 text-sm text-slate-300">
          Ludo online cu prietenii, fără reclame, oferte sau monede.
        </p>
      </div>

      {!isSupabaseConfigured && (
        <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200">
          Serverul Supabase nu este configurat încă. Copiază{' '}
          <code className="font-mono">.env.example</code> în{' '}
          <code className="font-mono">.env</code> și completează{' '}
          <code className="font-mono">VITE_SUPABASE_URL</code> și{' '}
          <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code>.
        </div>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl">
        <div>
          <label
            htmlFor="nickname-input"
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-300 uppercase"
          >
            Porecla ta
          </label>
          <input
            id="nickname-input"
            type="text"
            value={nickname}
            maxLength={MAX_NICKNAME_LENGTH}
            autoComplete="nickname"
            placeholder="Ex: Ana"
            onChange={(event) => {
              setNickname(event.target.value)
              if (localError) setLocalError(null)
              if (error) onClearError()
            }}
            disabled={busy}
            className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-slate-400 focus:outline-none disabled:opacity-60"
          />
        </div>

        <button
          type="button"
          onClick={() => void handleCreate()}
          disabled={busy || !isSupabaseConfigured}
          className="min-h-12 w-full cursor-pointer rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white shadow-lg transition hover:bg-emerald-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Se procesează...' : 'Creează cameră'}
        </button>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="h-px flex-1 bg-slate-800" />
          <span>sau</span>
          <span className="h-px flex-1 bg-slate-800" />
        </div>

        <form onSubmit={(event) => void handleJoin(event)} className="space-y-2.5">
          <label
            htmlFor="room-code-input"
            className="block text-xs font-semibold tracking-wide text-slate-300 uppercase"
          >
            Intră cu cod
          </label>
          <div className="flex gap-2">
            <input
              id="room-code-input"
              type="text"
              value={roomCode}
              maxLength={ROOM_CODE_LENGTH + 2}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="ABC234"
              onChange={(event) => {
                setRoomCode(event.target.value.toUpperCase())
                if (localError) setLocalError(null)
                if (error) onClearError()
              }}
              disabled={busy}
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-center font-mono text-base font-semibold tracking-widest text-white uppercase placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-500 focus:border-slate-400 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || !isSupabaseConfigured}
              className="min-h-12 shrink-0 cursor-pointer rounded-xl border border-slate-600 bg-slate-800 px-4 text-sm font-semibold text-white transition hover:bg-slate-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Intră
            </button>
          </div>
        </form>

        {displayError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200"
          >
            {displayError}
          </p>
        )}
      </section>

      {onOpenLocalDev && (
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={onOpenLocalDev}
            className="cursor-pointer text-xs font-medium text-slate-400 underline decoration-slate-600 underline-offset-4 transition hover:text-slate-200"
          >
            Deschide jocul local (doar dezvoltare)
          </button>
        </div>
      )}
    </main>
  )
}
