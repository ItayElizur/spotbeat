export interface PlayerGuessStatus {
  playerId: string
  name: string
  songCorrect: boolean | null
  artistCorrect: boolean | null
}

interface Props {
  statuses: PlayerGuessStatus[]
  raceWinner: { winnerName: string; card: { name: string } } | null
}

export default function RaceLeaderboard({ statuses, raceWinner }: Props) {
  return (
    <div className="bg-surface border border-np rounded-xl overflow-hidden shadow-glow-p">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between">
        <span className="text-np font-black text-sm uppercase tracking-wider">🏁 Race</span>
        {raceWinner && (
          <span className="text-ng text-xs font-bold animate-fadeIn">
            {raceWinner.winnerName} got {raceWinner.card.name}! 🏆
          </span>
        )}
      </div>
      {statuses.map(s => {
        const won = s.songCorrect && s.artistCorrect
        return (
          <div key={s.playerId}
            className={`flex items-center gap-3 px-3 py-2 border-b border-border last:border-0 text-sm
                        ${won ? 'bg-[rgba(0,255,135,.05)]' : ''}`}>
            <span className="font-bold flex-1 text-white truncate">{s.name}</span>
            <div className="flex gap-1 shrink-0">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border
                ${s.songCorrect ? 'bg-[rgba(0,255,135,.15)] text-ng border-ng/30' : 'bg-surface text-muted border-border'}`}>
                Song {s.songCorrect ? '✓' : '?'}
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border
                ${s.artistCorrect ? 'bg-[rgba(0,255,135,.15)] text-ng border-ng/30' : 'bg-surface text-muted border-border'}`}>
                Artist {s.artistCorrect ? '✓' : '?'}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
