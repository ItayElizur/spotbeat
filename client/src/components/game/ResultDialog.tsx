import { TransitionStartPayload, Player } from '@spotbeat/types'
import type { GuessResultPayload } from '@spotbeat/types'

interface Props {
  data: TransitionStartPayload
  players: Player[]
  myPlayerId: string | null
  myStealWon: boolean
  myTokenPlaced: boolean
  wasBeatenToPunch: boolean
  lastGuessResult: GuessResultPayload | null
  secondsLeft: number
  isFullSongPlaying: boolean
  isRace: boolean
  skipVotes: number
  totalSkipPlayers: number
  mySkipVoteSubmitted: boolean
  onFullSong: () => void
  onSkip: () => void
}

function getHeadline(
  nameCorrect: boolean | null,
  artistCorrect: boolean | null,
  placementCorrect: boolean,
  stolen: boolean,
  discardReason?: 'timeout' | 'wrong' | 'gave-up'
): string {
  if (stolen) return 'PICKPOCKETED! 😤'
  if (!placementCorrect) {
    if (discardReason === 'timeout') return "Time's Up, Buttercup! ⏰"
    if (discardReason === 'gave-up') return "Raised the White Flag 🏳️"
    if (nameCorrect && artistCorrect) return "Knew It, Blew It 😩"
    if (nameCorrect) return "Got the Song, Lost the Plot 😬"
    if (artistCorrect) return "One-Trick Band Knowledge 🥁"
    return "Did You Even Listen? 😂"
  }
  if (nameCorrect && artistCorrect) return 'Musical Savant! 🎸'
  if (nameCorrect) return "You Know the Tune, Not the Act 😅"
  if (artistCorrect) return "Knew the Band, Not the Song 🤷"
  return 'Silent But Correct 🤫'
}

function getRaceHeadline(isWinner: boolean, cardDiscarded: boolean): string {
  if (cardDiscarded) return "Nobody Got It! 💨"
  if (isWinner) return "Speed Demon! 🏎️"
  return "Beaten to the Punch! 🏁"
}

function getRivalHeadline(
  myStealWon: boolean,
  myTokenPlaced: boolean,
  wasBeatenToPunch: boolean,
  cardOwnerId: string | null
): string {
  if (myStealWon) return "Heist Complete! 🤑"
  if (wasBeatenToPunch) return "Beaten to the Punch 😤"
  if (myTokenPlaced) return "So Close, No Card 😔"
  if (!cardOwnerId) return "Card Discarded 💨"
  return "Card Revealed 🎵"
}

export default function ResultDialog({
  data,
  players,
  myPlayerId,
  myStealWon,
  myTokenPlaced,
  wasBeatenToPunch,
  lastGuessResult,
  secondsLeft,
  isFullSongPlaying,
  isRace,
  skipVotes,
  totalSkipPlayers,
  mySkipVoteSubmitted,
  onFullSong,
  onSkip,
}: Props) {
  const {
    card,
    placementCorrect,
    nameCorrect,
    artistCorrect,
    cardOwnerId,
    activePlayerId,
    nextPlayerName,
    transitionSeconds,
    discardReason,
  } = data

  const isActivePlayer = myPlayerId === activePlayerId
  const activePlayer = players.find(p => p.id === activePlayerId)
  const cardOwner = players.find(p => p.id === cardOwnerId)
  const stolen = !!(cardOwnerId && cardOwnerId !== activePlayerId)

  const progress = transitionSeconds > 0 ? secondsLeft / transitionSeconds : 0
  const barWidth = `${Math.max(0, progress) * 100}%`

  const tokensEarned = lastGuessResult
    ? lastGuessResult.field === 'both' ? 2
      : (lastGuessResult.field === 'name' || lastGuessResult.field === 'artist') ? 1
      : 0
    : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-[390px] bg-card border border-border rounded-2xl shadow-[0_0_60px_rgba(0,0,0,.8)] overflow-hidden">

        {/* Album art header */}
        <div className="relative bg-gradient-to-br from-[#1a003d] to-[#003d1a] h-[140px] flex items-center justify-center">
          {card.albumArtUrl ? (
            <img src={card.albumArtUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-70" />
          ) : (
            <span className="text-5xl z-10">🎵</span>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card/80 to-transparent" />
          <div className="absolute bottom-2 right-3 bg-black/70 border border-ng rounded-lg px-2.5 py-1
                          font-black text-ng text-base font-mono z-10">
            {card.year}
          </div>
          {!isActivePlayer && !isRace && (
            <div className="absolute top-2 left-3 bg-nb/20 border border-nb/40 rounded-lg px-2.5 py-1
                            text-xs font-bold text-nb z-10">
              {activePlayer?.name ?? 'Player'}'s turn
            </div>
          )}
        </div>

        <div className="px-5 pt-4 pb-2 flex flex-col gap-3">
          {/* Song info */}
          <div>
            <div className="font-bold text-white text-base leading-tight">{card.name}</div>
            <div className="text-muted text-sm">{card.artist} · {card.year}</div>
          </div>

          {isRace ? (
            <>
              <div className="text-center font-black text-xl text-white py-1">
                {getRaceHeadline(myPlayerId === cardOwnerId, !cardOwnerId)}
              </div>
              <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 text-sm ${
                myPlayerId === cardOwnerId
                  ? 'bg-[rgba(0,255,135,.07)] border-ng text-ng'
                  : cardOwnerId
                  ? 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
                  : 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
              }`}>
                <span className="font-bold">
                  {myPlayerId === cardOwnerId ? '🏆' : cardOwnerId ? '✗' : '💨'}
                </span>
                <span>
                  {myPlayerId === cardOwnerId
                    ? 'Card added to your timeline!'
                    : cardOwnerId
                    ? `${cardOwner?.name ?? 'Someone'} got it`
                    : 'Card discarded — nobody got it in time'}
                </span>
              </div>
              {myPlayerId === cardOwnerId && tokensEarned > 0 && (
                <div className="text-center text-sm font-bold text-gold">
                  +{tokensEarned} token{tokensEarned !== 1 ? 's' : ''} 🪙
                </div>
              )}
              <div>
                <div className="text-[11px] text-muted">Next card:</div>
                <div className="text-base font-extrabold text-nb">Coming right up!</div>
              </div>
            </>
          ) : isActivePlayer ? (
            <>
              {/* Headline */}
              <div className="text-center font-black text-xl text-white py-1">
                {getHeadline(nameCorrect, artistCorrect, placementCorrect, stolen, discardReason)}
              </div>

              {stolen && (
                <div className="text-center text-xs text-muted italic px-2">
                  You placed it wrong — and {cardOwner?.name ?? 'they'} knew exactly where it belonged.
                </div>
              )}

              {/* Result rows */}
              <div className="flex flex-col gap-1.5">
                {nameCorrect !== null && (
                  <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 text-sm ${
                    nameCorrect
                      ? 'bg-[rgba(0,255,135,.07)] border-ng text-ng'
                      : 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
                  }`}>
                    <span className="font-bold">{nameCorrect ? '✅' : '❌'}</span>
                    <span>Song name</span>
                  </div>
                )}
                {artistCorrect !== null && (
                  <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 text-sm ${
                    artistCorrect
                      ? 'bg-[rgba(0,255,135,.07)] border-ng text-ng'
                      : 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
                  }`}>
                    <span className="font-bold">{artistCorrect ? '✅' : '❌'}</span>
                    <span>Artist name</span>
                  </div>
                )}
                <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 text-sm ${
                  placementCorrect && !stolen
                    ? 'bg-[rgba(0,255,135,.07)] border-ng text-ng'
                    : stolen
                    ? 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
                    : 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
                }`}>
                  <span className="font-bold">{placementCorrect && !stolen ? '✅' : '❌'}</span>
                  <span>
                    {stolen
                      ? `Stolen by ${cardOwner?.name ?? 'rival'}`
                      : !placementCorrect
                      ? discardReason === 'gave-up'
                        ? 'You gave up — card discarded'
                        : discardReason === 'timeout'
                        ? 'Time ran out — card discarded'
                        : 'Wrong placement — card discarded'
                      : 'Placed correctly'}
                  </span>
                </div>
              </div>

              {tokensEarned > 0 && (
                <div className="text-center text-sm font-bold text-gold">
                  +{tokensEarned} token{tokensEarned !== 1 ? 's' : ''} 🪙
                </div>
              )}
            </>
          ) : (
            <>
              {/* Rival headline */}
              <div className="text-center font-black text-xl text-white py-1">
                {getRivalHeadline(myStealWon, myTokenPlaced, wasBeatenToPunch, cardOwnerId ?? null)}
              </div>

              {/* Active player placement result */}
              <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 text-sm ${
                placementCorrect && !stolen
                  ? 'bg-[rgba(0,255,135,.07)] border-ng text-ng'
                  : stolen
                  ? 'bg-[rgba(255,215,0,.07)] border-gold text-gold'
                  : 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
              }`}>
                <span className="font-bold">
                  {placementCorrect && !stolen ? '✅' : stolen ? '🪙' : '❌'}
                </span>
                <span>
                  {activePlayer?.name ?? 'They'}:{' '}
                  {placementCorrect && !stolen
                    ? 'placed correctly — kept the card'
                    : stolen
                    ? `placed wrong — stolen by ${cardOwner?.name ?? 'a rival'}`
                    : 'placed wrong — card discarded'}
                </span>
              </div>

              {/* My steal result */}
              {(myStealWon || myTokenPlaced || wasBeatenToPunch) ? (
                <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 text-sm ${
                  myStealWon
                    ? 'bg-[rgba(255,215,0,.1)] border-gold text-gold'
                    : 'bg-[rgba(255,68,102,.07)] border-danger text-danger'
                }`}>
                  <span className="font-bold">{myStealWon ? '🪙' : '✗'}</span>
                  <span>
                    {myStealWon
                      ? 'Heist successful! Card added to your timeline.'
                      : wasBeatenToPunch
                      ? 'Beaten to the punch — that slot was already taken.'
                      : 'Placed at wrong slot — no card.'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg border-l-4 border-border text-sm text-muted">
                  <span>—</span>
                  <span>You passed this one</span>
                </div>
              )}

              {/* Next up */}
              <div>
                <div className="text-[11px] text-muted">Next up:</div>
                <div className="text-base font-extrabold text-nb">{nextPlayerName}'s turn</div>
              </div>
            </>
          )}
        </div>

        {/* Controls */}
        <div className="px-5 py-3 border-t border-border flex items-center gap-2.5">
          {!isFullSongPlaying ? (
            <button
              onClick={onFullSong}
              className="flex-1 py-2 border border-nb bg-[rgba(0,212,255,.08)] text-nb font-bold
                         text-xs rounded-lg hover:bg-[rgba(0,212,255,.18)] transition-all
                         flex items-center justify-center gap-1.5"
            >
              ▶ Full Song
            </button>
          ) : (
            <div className="flex-1 py-2 border border-ng bg-[rgba(0,255,135,.08)] text-ng font-bold
                            text-xs rounded-lg flex items-center justify-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-ng animate-pulse inline-block" />
              Playing…
            </div>
          )}
          <button
            onClick={onSkip}
            disabled={mySkipVoteSubmitted}
            className="py-2 px-4 border border-border bg-surface text-muted text-xs rounded-lg
                       hover:border-nb hover:text-nb transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {mySkipVoteSubmitted
              ? `Voted (${skipVotes}/${totalSkipPlayers})`
              : totalSkipPlayers > 1
              ? `Skip (${skipVotes}/${totalSkipPlayers})`
              : 'Skip →'}
          </button>
          {!isFullSongPlaying && (
            <div className="w-10 h-10 relative flex-shrink-0">
              <svg width="40" height="40" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="20" cy="20" r="16" fill="none" stroke="#2a2a45" strokeWidth="3" />
                <circle
                  cx="20" cy="20" r="16" fill="none" stroke="#00d4ff" strokeWidth="3"
                  strokeDasharray={`${2 * Math.PI * 16}`}
                  strokeDashoffset={`${2 * Math.PI * 16 * (1 - progress)}`}
                  style={{ transition: 'stroke-dashoffset 1s linear', filter: 'drop-shadow(0 0 4px #00d4ff)' }}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center font-black text-sm text-nb">
                {secondsLeft}
              </div>
            </div>
          )}
        </div>

        {/* Auto-advance bar */}
        {!isFullSongPlaying && (
          <div className="h-[3px] bg-surface">
            <div
              className="h-full bg-nb rounded-full origin-left"
              style={{ width: barWidth, transition: 'width 1s linear' }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
