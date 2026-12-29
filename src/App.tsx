function App() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-6 grid h-16 w-16 grid-cols-2 gap-1.5 rounded-2xl bg-slate-900 p-2 shadow-lg ring-1 ring-slate-800">
        <span className="rounded-md bg-red-500" />
        <span className="rounded-md bg-green-500" />
        <span className="rounded-md bg-blue-500" />
        <span className="rounded-md bg-yellow-400" />
      </div>

      <h1 className="text-4xl font-bold tracking-tight text-white">PureLudo</h1>
      <p className="mt-3 text-base leading-relaxed text-slate-300">
        Ludo online cu prietenii, fără reclame, oferte sau monede.
      </p>

      <div className="mt-8 w-full rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <p className="text-sm font-medium text-emerald-400">
          Etapa 1 este pregătită
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Scheletul proiectului este configurat cu Vite, React, TypeScript strict, Tailwind CSS și Vitest.
        </p>
      </div>
    </main>
  )
}

export default App
