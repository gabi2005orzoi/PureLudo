import { LocalGameScreen } from './features/board/LocalGameScreen.tsx'

function App() {
  if (import.meta.env.DEV) {
    return <LocalGameScreen />
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-6 grid h-16 w-16 grid-cols-2 gap-1.5 rounded-2xl bg-slate-900 p-2 shadow-lg ring-1 ring-slate-800">
        <span className="rounded-md bg-red-600" />
        <span className="rounded-md bg-emerald-600" />
        <span className="rounded-md bg-blue-600" />
        <span className="rounded-md bg-amber-500" />
      </div>

      <h1 className="text-4xl font-bold tracking-tight text-white">PureLudo</h1>
      <p className="mt-3 text-base leading-relaxed text-slate-300">
        Ludo online cu prietenii, fără reclame, oferte sau monede.
      </p>
    </main>
  )
}

export default App
