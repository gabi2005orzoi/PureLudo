import { useState } from 'react'
import { LocalGameScreen } from './features/board/LocalGameScreen.tsx'
import { OnlineGameScreen } from './features/board/OnlineGameScreen.tsx'
import { LobbyScreen } from './features/room/LobbyScreen.tsx'
import { StartScreen } from './features/room/StartScreen.tsx'
import { useRoom } from './features/room/useRoom.ts'

function App() {
  const [devLocalMode, setDevLocalMode] = useState(false)
  const {
    userId,
    snapshot,
    match,
    pendingTransition,
    onlineUserIds,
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
  } = useRoom()

  if (import.meta.env.DEV && devLocalMode) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setDevLocalMode(false)}
          className="fixed bottom-2 left-2 z-50 cursor-pointer rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1 text-[11px] font-medium text-slate-300 shadow hover:bg-slate-800"
        >
          ← Online
        </button>
        <LocalGameScreen />
      </div>
    )
  }

  if (loading) {
    return (
      <main className="mx-auto flex min-h-svh w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <p className="text-sm font-medium text-slate-300">
          Se conectează la PureLudo...
        </p>
      </main>
    )
  }

  if (snapshot && userId && match && snapshot.room.status !== 'lobby') {
    return (
      <OnlineGameScreen
        userId={userId}
        snapshot={snapshot}
        match={match}
        pendingTransition={pendingTransition}
        busy={busy}
        error={error}
        onRoll={rollDice}
        onMoveToken={moveToken}
        onLeaveRoom={leaveRoom}
        onAcknowledgeTransition={acknowledgeTransition}
      />
    )
  }

  if (snapshot && userId) {
    return (
      <LobbyScreen
        userId={userId}
        snapshot={snapshot}
        onlineUserIds={onlineUserIds}
        busy={busy}
        error={error}
        onSetColor={setColor}
        onSetReady={setReady}
        onStartMatch={startMatch}
        onLeaveRoom={leaveRoom}
      />
    )
  }

  return (
    <StartScreen
      busy={busy}
      error={error}
      onClearError={clearError}
      onCreateRoom={createRoom}
      onJoinRoom={joinRoom}
      onOpenLocalDev={
        import.meta.env.DEV ? () => setDevLocalMode(true) : undefined
      }
    />
  )
}

export default App
