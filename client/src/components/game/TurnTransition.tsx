import { useEffect, useRef } from 'react'
import { TransitionStartPayload, Player } from '@spotbeat/types'

interface Props {
  data: TransitionStartPayload
  players: Player[]
  myPlayerId: string | null
  secondsLeft: number
  isFullSongPlaying: boolean
  onFullSong: () => void
  onSkip: () => void
}

export default function TurnTransition({
  data,
  players,
  myPlayerId,
  secondsLeft,
  isFullSongPlaying,
  onFullSong,
  onSkip,
}: Props) {
  const { card, placementCorrect, nameCorrect, artistCorrect, cardOwnerId, nextPlayerName, transitionSeconds } = data

  const radius = 22
  const circumference = 2 * Math.PI * radius
  const progress = secondsLeft / transitionSeconds
  const dashOffset = circumference * (1 - progress)

  const cardOwner = players.find(p => p.id === cardOwnerId)
  const isStolen = cardOwnerId && cardOwnerId !== players.find(p =>
    p.id !== myPlayerId && p.id === cardOwnerId
  )?.id

  // Auto-close bar width
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!barRef.current) return
    barRef.current.style.transform = `scaleX(${progress})`
  }, [progress])

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-50 bg-card border-t-2 border-ng rounded-t-2xl
                 shadow-[0_-8px_40px_rgba(0,0,0,.7)] animate-slideUp"
      style={{ animation: 'slideUp 0.45s cubic-bezier(0.25,0.46,0.45,0.94) forwards' }}
    >
      <style>{`
        @keyframes slideUp { from { transform: translateY(100%) } to { transform: translateY(0) } }
      `}</style>

      <div className="max-w-[860px] mx-auto px-5 py-4">
        {/* Skip row */}
        <div className="flex justify-end mb-3">
          <button
            onClick={onSkip}
            className="px-3.5 py-1.5 border border-border bg-surface text-muted text-xs rounded-lg
                       hover:border-nb hover:text-nb transition-all"
          >
            Skip →
          </button>
        </div>

        <div className="flex gap-4 items-start mb-4">
          {/* Album art thumb */}
          <div className="w-[54px] h-[54px] rounded-[9px] overflow-hidden flex-shrink-0 border-2 border-ng shadow-glow-g bg-gradient-to-br from-[#1a003d] to-[#003d1a] flex items-center justify-center text-xl relative">
            <span>🎵</span>
            {card.albumArtUrl && (
              <img src={card.albumArtUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
            )}
          </div>

          {/* Result details */}
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-muted mb-1.5">
              {card.name} · <span className="text-[#555577]">{card.year}</span>
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {nameCorrect !== null && (
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-xl border ${
                  nameCorrect
                    ? 'bg-[rgba(0,255,135,.15)] text-ng border-[rgba(0,255,135,.3)]'
                    : 'bg-[rgba(255,68,102,.15)] text-danger border-[rgba(255,68,102,.3)]'
                }`}>
                  Song {nameCorrect ? '✓' : '✗'}
                </span>
              )}
              {artistCorrect !== null && (
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-xl border ${
                  artistCorrect
                    ? 'bg-[rgba(0,255,135,.15)] text-ng border-[rgba(0,255,135,.3)]'
                    : 'bg-[rgba(255,68,102,.15)] text-danger border-[rgba(255,68,102,.3)]'
                }`}>
                  Artist {artistCorrect ? '✓' : '✗'}
                </span>
              )}
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-xl border ${
                placementCorrect
                  ? 'bg-[rgba(0,255,135,.15)] text-ng border-[rgba(0,255,135,.3)]'
                  : 'bg-[rgba(255,68,102,.15)] text-danger border-[rgba(255,68,102,.3)]'
              }`}>
                {placementCorrect
                  ? (cardOwner ? `${cardOwner.id === myPlayerId ? 'You keep' : `${cardOwner.name} wins`} the card ✓` : 'Correct ✓')
                  : 'Placement ✗ — discarded'}
              </span>
            </div>
          </div>
        </div>

        {/* Next player + controls row */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] text-muted mb-0.5">Next up:</div>
            <div className="text-lg font-extrabold text-nb">{nextPlayerName}'s turn</div>
          </div>

          <div className="flex items-center gap-3">
            {/* Full song button */}
            {!isFullSongPlaying ? (
              <button
                onClick={onFullSong}
                className="px-4 py-2 border border-nb bg-[rgba(0,212,255,.08)] text-nb font-bold
                           text-xs rounded-lg hover:bg-[rgba(0,212,255,.18)] transition-all
                           flex items-center gap-1.5"
              >
                🎵 Full Song
              </button>
            ) : (
              <div className="px-4 py-2 border border-ng bg-[rgba(0,255,135,.08)] text-ng font-bold
                              text-xs rounded-lg flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-ng animate-pulse inline-block" />
                Playing full song…
              </div>
            )}

            {/* Countdown ring */}
            {!isFullSongPlaying && (
              <div className="relative w-[52px] h-[52px] flex-shrink-0">
                <svg width="52" height="52" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="26" cy="26" r={radius} fill="none" stroke="#2a2a45" strokeWidth="3" />
                  <circle
                    cx="26" cy="26" r={radius} fill="none" stroke="#00d4ff" strokeWidth="3"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    style={{ transition: 'stroke-dashoffset 1s linear', filter: 'drop-shadow(0 0 4px #00d4ff)' }}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center font-black text-lg text-nb">
                  {secondsLeft}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Auto-advance bar */}
        {!isFullSongPlaying && (
          <div className="mt-3 h-[3px] bg-surface rounded-full overflow-hidden">
            <div
              ref={barRef}
              className="h-full bg-ng rounded-full origin-left"
              style={{ transform: `scaleX(${progress})`, transition: 'transform 1s linear' }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
