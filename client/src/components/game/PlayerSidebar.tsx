import { Player } from '@spotbeat/types'

interface OpponentCardProps {
  player: Player
  isActive: boolean
  isRace: boolean
}

function OpponentCard({ player, isActive, isRace }: OpponentCardProps) {
  return (
    <div className={`bg-bg rounded-[9px] p-[9px] border transition-all ${
      isActive ? 'border-nb shadow-glow-b' : 'border-border'
    }`}>
      <div className="flex justify-between items-center mb-[5px]">
        <span className={`text-xs font-bold truncate max-w-[90px] ${isActive ? 'text-nb' : 'text-white'}`}>
          {player.name}
        </span>
        {!isRace && <span className="text-[10px] text-gold">🪙×{player.tokens}</span>}
      </div>
      <div className="flex flex-wrap gap-[3px]">
        {player.timeline.map(card => (
          <div
            key={card.id}
            className="w-[15px] h-[15px] rounded-[3px] bg-ng border border-ng"
            title={card.name}
          />
        ))}
        {player.timeline.length === 0 && (
          <div className="w-[15px] h-[15px] rounded-[3px] bg-surface border border-border" />
        )}
      </div>
    </div>
  )
}

interface Props {
  players: Player[]
  myPlayerId: string | null
  activePlayerId: string | null
  isRace: boolean
}

export default function PlayerSidebar({ players, myPlayerId, activePlayerId, isRace }: Props) {
  const opponents = players.filter(p => p.id !== myPlayerId)

  const content = (
    <div className="flex flex-col gap-2">
      <div className="text-[10px] text-muted uppercase tracking-widest mb-0.5">Opponents</div>
      {opponents.map(p => (
        <OpponentCard key={p.id} player={p} isActive={p.id === activePlayerId} isRace={isRace} />
      ))}
      {opponents.length === 0 && (
        <p className="text-muted text-[10px] italic">No opponents yet</p>
      )}
      {opponents.length > 0 && !isRace && (
        <div className="mt-1 rounded-lg border border-[rgba(180,79,255,.2)] bg-[rgba(180,79,255,.06)] px-2 py-1.5 text-[11px] text-muted">
          💡 They can spend tokens to try to steal your card!
        </div>
      )}
    </div>
  )

  return (
    <>
      {/* Desktop */}
      <div className="hidden lg:block w-[156px] flex-shrink-0">{content}</div>

      {/* Mobile: floating pill */}
      <div className="lg:hidden fixed bottom-4 left-4 z-40">
        <details className="group">
          <summary className="list-none cursor-pointer bg-card border border-border rounded-full
                              px-4 py-2 text-sm text-white shadow-lg select-none">
            Players ▸
          </summary>
          <div className="absolute bottom-full mb-2 left-0 w-48 bg-card border border-border
                          rounded-xl p-3 shadow-xl">
            {content}
          </div>
        </details>
      </div>
    </>
  )
}
