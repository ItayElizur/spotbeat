import { useNavigate, useLocation } from 'react-router-dom'
import { Player } from '@spotbeat/types'
import PageShell from '../components/layout/PageShell'
import Logo from '../components/layout/Logo'

interface LocationState {
  winnerId: string
  players: Player[]
}

export default function GameOver() {
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = location.state as LocationState | null

  const players = locationState?.players ?? []
  const winnerId = locationState?.winnerId ?? null
  const winner = players.find(p => p.id === winnerId) ?? null

  // Sort players by timeline length descending for standings
  const standings = [...players].sort((a, b) => b.timeline.length - a.timeline.length)

  if (!locationState) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center min-h-[100dvh] gap-8">
          <Logo size="lg" />
          <div className="bg-card border border-border rounded-2xl p-10 flex flex-col items-center gap-4 w-full max-w-sm text-center">
            <p className="text-gold text-6xl">&#127942;</p>
            <h1 className="text-4xl font-black text-white">Game Over!</h1>
          </div>
          <button
            onClick={() => navigate('/')}
            className="min-h-[44px] min-w-[160px] bg-ng text-bg font-black text-lg rounded-xl px-8 py-3 hover:shadow-glow-g transition-all"
          >
            Play Again
          </button>
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell>
      <div className="flex flex-col items-center justify-center min-h-[100dvh] gap-8 py-12">
        <Logo size="lg" />

        {/* Winner card */}
        <div className="bg-card border border-border rounded-2xl p-10 flex flex-col items-center gap-6 w-full max-w-sm text-center shadow-glow-g">
          <p className="text-gold text-6xl">&#127942;</p>
          <h1 className="text-4xl font-black text-white">Game Over!</h1>
          {winner && (
            <div className="flex flex-col items-center gap-1">
              <p className="text-muted text-sm">Winner</p>
              <p className="text-ng text-2xl font-black">{winner.name}</p>
              <p className="text-muted text-sm">{winner.timeline.length} cards</p>
            </div>
          )}
        </div>

        {/* Final standings */}
        {standings.length > 1 && (
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-sm flex flex-col gap-3">
            <h2 className="text-white font-bold text-base">Final Standings</h2>
            <ol className="flex flex-col gap-2">
              {standings.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 min-h-[40px]">
                  <span className="text-muted text-sm w-5 text-right">{i + 1}.</span>
                  <span className={`flex-1 font-medium ${p.id === winnerId ? 'text-ng' : 'text-white'}`}>
                    {p.name}
                    {p.id === winnerId && <span className="ml-2 text-gold text-xs">&#127942;</span>}
                  </span>
                  <span className="text-muted text-sm">{p.timeline.length} cards</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <button
          onClick={() => navigate('/')}
          className="min-h-[44px] min-w-[160px] bg-ng text-bg font-black text-lg rounded-xl px-8 py-3 hover:shadow-glow-g transition-all"
        >
          Play Again
        </button>
      </div>
    </PageShell>
  )
}
