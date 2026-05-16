import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { socket } from '../lib/socket'
import { useGame } from '../context/GameContext'
import { EV, Player, TransitionStartPayload } from '@spotbeat/types'
import type {
  TurnStartedPayload, TimerTickPayload, GuessResultPayload,
  AlbumArtRevealPayload, PlacementResultPayload, TokenResultPayload,
  RaceWinnerPayload, GameOverPayload, PlaybackCommandPayload,
  StealWindowStartPayload, SkipVoteUpdatedPayload,
} from '@spotbeat/types'
import Timeline from '../components/game/Timeline'
import GuessPanel from '../components/game/GuessPanel'
import AlbumArt from '../components/game/AlbumArt'
import PlayerSidebar from '../components/game/PlayerSidebar'
import ResultDialog from '../components/game/ResultDialog'
import RaceLeaderboard, { PlayerGuessStatus } from '../components/game/RaceLeaderboard'
import { playTrack, stopPlayback, initPlaybackSDK, openSpotifyAuthPopup } from '../lib/spotify'
import Logo from '../components/layout/Logo'

export default function Game() {
  const { roomId } = useParams<{ roomId: string }>()
  const navigate = useNavigate()
  const { state } = useGame()
  const room = state.room
  const myPlayerId = state.myPlayerId

  // ── Playback SDK ─────────────────────────────────────────────────
  const [sdkReady, setSdkReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [activeTrackUri, setActiveTrackUri] = useState<string | null>(null)

  // ── Song clip timer (client-side, counts DOWN from clipDuration) ──
  const [songSecsLeft, setSongSecsLeft] = useState(0)
  const [songTimerActive, setSongTimerActive] = useState(false)

  // ── Turn state ───────────────────────────────────────────────────
  const [activePlayerId, setActivePlayerId] = useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [timerRunning, setTimerRunning] = useState(false)

  // ── Steal window ─────────────────────────────────────────────────
  const [stealWindowActive, setStealWindowActive] = useState(false)
  const [stealWindowSecsLeft, setStealWindowSecsLeft] = useState(0)
  const [stealWindowLockedPos, setStealWindowLockedPos] = useState<number | null>(null)

  // ── Card art ─────────────────────────────────────────────────────
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set())
  const [revealedArt, setRevealedArt] = useState<Map<string, string>>(new Map())

  // ── Guess inputs ─────────────────────────────────────────────────
  const [songName, setSongName] = useState('')
  const [artistName, setArtistName] = useState('')

  // ── Placement UX ─────────────────────────────────────────────────
  const [selectedPosition, setSelectedPosition] = useState<number | null>(null)
  const [selectedPositions, setSelectedPositions] = useState<number[]>([])
  const [rivalPosition, setRivalPosition] = useState<number | null>(null)
  const [rivalLocked, setRivalLocked] = useState(false)
  const [rivalPassed, setRivalPassed] = useState(false)
  const [guessMade, setGuessMade] = useState(false)

  // ── Transition overlay ───────────────────────────────────────────
  const [transitionData, setTransitionData] = useState<TransitionStartPayload | null>(null)
  const [transitionSecsLeft, setTransitionSecsLeft] = useState(0)
  const [isFullSongPlaying, setIsFullSongPlaying] = useState(false)
  const [myStealWon, setMyStealWon] = useState(false)
  const [myTokenPlaced, setMyTokenPlaced] = useState(false)
  const [wasBeatenToPunch, setWasBeatenToPunch] = useState(false)

  // ── Race give-up ─────────────────────────────────────────────────
  const [myRaceGaveUp, setMyRaceGaveUp] = useState(false)

  // ── Skip vote ─────────────────────────────────────────────────────
  const [skipVotes, setSkipVotes] = useState(0)
  const [totalSkipPlayers, setTotalSkipPlayers] = useState(1)
  const [mySkipVoteSubmitted, setMySkipVoteSubmitted] = useState(false)

  // ── Misc ─────────────────────────────────────────────────────────
  const [toast, setToast] = useState<string | null>(null)
  const [raceWinner, setRaceWinner] = useState<RaceWinnerPayload | null>(null)
  const [guessStatuses, setGuessStatuses] = useState<Map<string, PlayerGuessStatus>>(new Map())
  const [lastGuessResult, setLastGuessResult] = useState<GuessResultPayload | null>(null)

  const myPlayer = room?.players.find(p => p.id === myPlayerId) ?? null
  const myPlayerRef = useRef(myPlayer)
  myPlayerRef.current = myPlayer

  // Stable refs for values needed inside socket handlers without re-registering
  const activePlayerIdRef = useRef(activePlayerId)
  activePlayerIdRef.current = activePlayerId
  const isRaceRef = useRef(false)
  const prevPlayersRef = useRef<Player[]>([])

  const isMyTurn = activePlayerId === myPlayerId && room?.settings.gameMode !== 'race'
  const isRace = room?.settings.gameMode === 'race'
  isRaceRef.current = isRace
  const isStealMode = room?.settings.gameMode === 'steal'
  const activePlayer = room?.players.find(p => p.id === activePlayerId) ?? null
  const isSpectator = myPlayer?.isSpectator ?? false

  const canStealThisTurn = isStealMode && !isMyTurn && activePlayerId !== null
                           && (myPlayer?.tokens ?? 0) > 0
                           && stealWindowActive

  function showToast(msg: string, ms = 3000) {
    setToast(msg)
    setTimeout(() => setToast(null), ms)
  }

  // ── SDK init ─────────────────────────────────────────────────────
  useEffect(() => {
    initPlaybackSDK()
      .then(() => setSdkReady(true))
      .catch(err => console.error('Spotify SDK init failed:', err))
  }, [])

  // Stop music when component unmounts (navigate away without using exit button)
  useEffect(() => {
    return () => { stopPlayback().catch(console.error) }
  }, [])

  // ── Song clip countdown ──────────────────────────────────────────
  useEffect(() => {
    if (!songTimerActive) return
    if (songSecsLeft <= 0) {
      setSongTimerActive(false)
      stopPlayback().catch(console.error)
      setPlaying(false)
      return
    }
    const iv = setInterval(() => setSongSecsLeft(s => Math.max(0, s - 1)), 1000)
    return () => clearInterval(iv)
  }, [songTimerActive, songSecsLeft])

  // ── Steal window countdown ────────────────────────────────────────
  useEffect(() => {
    if (!stealWindowActive) return
    const iv = setInterval(() => {
      setStealWindowSecsLeft(s => Math.max(0, s - 1))
    }, 1000)
    return () => clearInterval(iv)
  }, [stealWindowActive])

  // ── Transition countdown ─────────────────────────────────────────
  useEffect(() => {
    if (!transitionData || isFullSongPlaying) return
    const iv = setInterval(() => {
      setTransitionSecsLeft(s => {
        if (s <= 1) { clearInterval(iv); return 0 }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(iv)
  }, [transitionData, isFullSongPlaying])

  // ── Disconnect detection ─────────────────────────────────────────
  useEffect(() => {
    if (!room) return
    const prev = prevPlayersRef.current
    const left = prev.filter(p => !room.players.some(r => r.id === p.id))
    left.forEach(p => showToast(`${p.name} left the game`))
    prevPlayersRef.current = room.players
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.players])

  // ── Socket event listeners ────────────────────────────────────────
  useEffect(() => {
    function onTurnStarted(p: TurnStartedPayload) {
      setActivePlayerId(p.playerId)
      setTimerRunning(false)
      setPlaying(false)
      setActiveTrackUri(null)
      setSongSecsLeft(0)
      setSongTimerActive(false)
      setSecondsLeft(room?.settings.guessTime ?? 60)
      setRaceWinner(null)
      setGuessStatuses(new Map())
      setSelectedPosition(null)
      setSelectedPositions([])
      setRivalPosition(null)
      setRivalLocked(false)
      setRivalPassed(false)
      setGuessMade(false)
      setSongName('')
      setArtistName('')
      setTransitionData(null)
      setIsFullSongPlaying(false)
      setLastGuessResult(null)
      setStealWindowActive(false)
      setStealWindowLockedPos(null)
      setMyStealWon(false)
      setMyTokenPlaced(false)
      setWasBeatenToPunch(false)
      setMyRaceGaveUp(false)
      setSkipVotes(0)
      setTotalSkipPlayers(room?.players.filter(p => !p.isSpectator).length ?? 1)
      setMySkipVoteSubmitted(false)
    }

    function onTimerTick(p: TimerTickPayload) {
      setSecondsLeft(p.secondsLeft)
      setTimerRunning(true)
    }

    function onGuessResult(p: GuessResultPayload) {
      setLastGuessResult(p)
      if (!isRaceRef.current) setGuessMade(true)
      if (p.tokenGranted) showToast(`+${p.field === 'both' ? '2' : '1'} token${p.field === 'both' ? 's' : ''}!`)
      else if (!p.correct) showToast('Guess incorrect')
      const mp = myPlayerRef.current
      if (myPlayerId && mp) {
        setGuessStatuses(prev => {
          const next = new Map(prev)
          next.set(myPlayerId, {
            playerId: myPlayerId,
            name: mp.name,
            songCorrect: p.field === 'name' || p.field === 'both' ? true : (prev.get(myPlayerId)?.songCorrect ?? null),
            artistCorrect: p.field === 'artist' || p.field === 'both' ? true : (prev.get(myPlayerId)?.artistCorrect ?? null),
          })
          return next
        })
      }
    }

    function onAlbumArtReveal(p: AlbumArtRevealPayload) {
      setRevealedIds(prev => new Set([...prev, p.trackId]))
      setRevealedArt(prev => new Map([...prev, [p.trackId, p.albumArtUrl]]))
    }

    function onPlacementResult(p: PlacementResultPayload) {
      if (!p.correct) {
        if (p.canRetry) {
          setSelectedPosition(null)
          showToast('❌ Wrong slot — try again!')
        } else {
          showToast('✗ Wrong placement — card discarded')
        }
      }
    }

    function onTokenResult(p: TokenResultPayload) {
      if (p.success) {
        if (p.stolenCard) {
          setMyStealWon(true)
          showToast(`🎉 You stole ${p.stolenCard.name}!`)
        } else {
          setMyTokenPlaced(true)
          setRivalLocked(true)
          showToast('Token placed!')
        }
      } else {
        if (p.reason === 'duplicate') {
          setWasBeatenToPunch(true)
          setRivalLocked(true)
          showToast('Beaten to the punch — slot already taken!')
        } else {
          showToast('Token placement failed')
        }
      }
    }

    function onRaceWinner(p: RaceWinnerPayload) {
      setRaceWinner(p)
    }

    function onTransitionStart(p: TransitionStartPayload) {
      setTransitionData(p)
      setTransitionSecsLeft(p.transitionSeconds)
      setPlaying(false)
      setSongTimerActive(false)
      setStealWindowActive(false)
    }

    function onFullSongPlaying() {
      setIsFullSongPlaying(true)
    }

    function onPlaybackCommand(p: PlaybackCommandPayload) {
      if (p.action === 'play') {
        const clipDuration = room?.settings.clipDuration ?? 30
        setActiveTrackUri(p.trackUri)
        setPlaying(true)
        setSongSecsLeft(clipDuration)
        setSongTimerActive(true)
        playTrack(p.trackUri).catch(err => {
          setPlaying(false)
          setSongTimerActive(false)
          const msg = (err as Error).message
          showToast(
            msg === 'Spotify Premium required' ? '⚠ Spotify Premium required for playback' :
            msg === 'Playback SDK not ready'   ? '⏳ Player still loading — try again' :
            'Playback error'
          )
        })
      } else {
        setPlaying(false)
        setSongTimerActive(false)
        stopPlayback().catch(console.error)
      }
    }

    function onStealWindowStart(p: StealWindowStartPayload) {
      setStealWindowActive(true)
      setStealWindowSecsLeft(p.secondsLeft)
      setStealWindowLockedPos(p.lockedPosition)
      setTimerRunning(false)
    }

    function onSkipVoteUpdated(p: SkipVoteUpdatedPayload) {
      setSkipVotes(p.votes)
      setTotalSkipPlayers(p.total)
    }

    function onGameOver(p: GameOverPayload) {
      navigate(`/room/${roomId}/game-over`, { state: { winnerId: p.winnerId, players: p.players } })
    }

    socket.on(EV.TURN_STARTED,        onTurnStarted as Parameters<typeof socket.on>[1])
    socket.on(EV.TIMER_TICK,          onTimerTick as Parameters<typeof socket.on>[1])
    socket.on(EV.GUESS_RESULT,        onGuessResult as Parameters<typeof socket.on>[1])
    socket.on(EV.ALBUM_ART_REVEAL,    onAlbumArtReveal as Parameters<typeof socket.on>[1])
    socket.on(EV.PLACEMENT_RESULT,    onPlacementResult as Parameters<typeof socket.on>[1])
    socket.on(EV.TOKEN_RESULT,        onTokenResult as Parameters<typeof socket.on>[1])
    socket.on(EV.RACE_WINNER,         onRaceWinner as Parameters<typeof socket.on>[1])
    socket.on(EV.TRANSITION_START,    onTransitionStart as Parameters<typeof socket.on>[1])
    socket.on(EV.FULL_SONG_PLAYING,   onFullSongPlaying)
    socket.on(EV.PLAYBACK_COMMAND,    onPlaybackCommand as Parameters<typeof socket.on>[1])
    socket.on(EV.STEAL_WINDOW_START,  onStealWindowStart as Parameters<typeof socket.on>[1])
    socket.on(EV.GAME_OVER,           onGameOver as Parameters<typeof socket.on>[1])
    socket.on(EV.SKIP_VOTE_UPDATED,   onSkipVoteUpdated as Parameters<typeof socket.on>[1])

    return () => {
      socket.off(EV.TURN_STARTED,       onTurnStarted as Parameters<typeof socket.on>[1])
      socket.off(EV.TIMER_TICK,         onTimerTick as Parameters<typeof socket.on>[1])
      socket.off(EV.GUESS_RESULT,       onGuessResult as Parameters<typeof socket.on>[1])
      socket.off(EV.ALBUM_ART_REVEAL,   onAlbumArtReveal as Parameters<typeof socket.on>[1])
      socket.off(EV.PLACEMENT_RESULT,   onPlacementResult as Parameters<typeof socket.on>[1])
      socket.off(EV.TOKEN_RESULT,       onTokenResult as Parameters<typeof socket.on>[1])
      socket.off(EV.RACE_WINNER,        onRaceWinner as Parameters<typeof socket.on>[1])
      socket.off(EV.TRANSITION_START,   onTransitionStart as Parameters<typeof socket.on>[1])
      socket.off(EV.FULL_SONG_PLAYING,  onFullSongPlaying)
      socket.off(EV.PLAYBACK_COMMAND,   onPlaybackCommand as Parameters<typeof socket.on>[1])
      socket.off(EV.STEAL_WINDOW_START, onStealWindowStart as Parameters<typeof socket.on>[1])
      socket.off(EV.GAME_OVER,          onGameOver as Parameters<typeof socket.on>[1])
      socket.off(EV.SKIP_VOTE_UPDATED,  onSkipVoteUpdated as Parameters<typeof socket.on>[1])
    }
  }, [roomId, navigate, room?.settings.guessTime, room?.settings.clipDuration, myPlayerId])

  // Client-side guess timer fallback
  useEffect(() => {
    if (!timerRunning || !room?.timerEndsAt) return
    const iv = setInterval(() => {
      const left = Math.max(0, Math.ceil((room.timerEndsAt! - Date.now()) / 1000))
      setSecondsLeft(left)
    }, 500)
    return () => clearInterval(iv)
  }, [timerRunning, room?.timerEndsAt])

  // ── Actions ───────────────────────────────────────────────────────
  function handlePlayPause() {
    if (isMyTurn || isRace) {
      if (!timerRunning) {
        // First press — server starts timer and sends PLAYBACK_COMMAND
        socket.emit(EV.REQUEST_PLAY)
        setTimerRunning(true)
      } else {
        // Timer already running — toggle local playback
        toggleLocalPlayback()
      }
    } else {
      toggleLocalPlayback()
    }
  }

  function toggleLocalPlayback() {
    if (playing) {
      stopPlayback().catch(console.error)
      setPlaying(false)
      setSongTimerActive(false)
    } else if (activeTrackUri) {
      if (songSecsLeft <= 0) {
        setSongSecsLeft(room?.settings.clipDuration ?? 30)
      }
      playTrack(activeTrackUri).catch(err => {
        const msg = (err as Error).message
        showToast(
          msg === 'Spotify Premium required' ? '⚠ Spotify Premium required for playback' :
          'Playback error'
        )
      })
      setPlaying(true)
      setSongTimerActive(true)
    }
  }

  function handleRestart() {
    if (!activeTrackUri) return
    playTrack(activeTrackUri).catch(console.error)
    setPlaying(true)
    setSongSecsLeft(room?.settings.clipDuration ?? 30)
    setSongTimerActive(true)
  }

  function handleLockIn() {
    const isOwnMode = room?.settings.gameMode === 'own'
    if (isOwnMode) {
      if (selectedPositions.length === 0) return
      if (songName.trim() || artistName.trim()) {
        socket.emit(EV.SUBMIT_GUESS, { songName: songName.trim(), artistName: artistName.trim() })
      }
      socket.emit(EV.PLACE_CARD, { position: selectedPositions[0], positions: selectedPositions })
      setSelectedPositions([])
    } else {
      if (selectedPosition === null) return
      if (songName.trim() || artistName.trim()) {
        socket.emit(EV.SUBMIT_GUESS, { songName: songName.trim(), artistName: artistName.trim() })
      }
      socket.emit(EV.PLACE_CARD, { position: selectedPosition })
      setSelectedPosition(null)
    }
  }

  function handleGiveUp() {
    socket.emit(EV.PLACE_CARD, { position: -1 })
  }

  const handleRivalLockIn = useCallback(() => {
    if (rivalPosition === null || !activePlayerId) return
    socket.emit(EV.USE_TOKEN, { targetPlayerId: activePlayerId, position: rivalPosition })
  }, [rivalPosition, activePlayerId])

  function toggleOwnPosition(pos: number) {
    setSelectedPositions(prev => {
      if (prev.includes(pos)) return prev.filter(p => p !== pos)
      const maxSlots = 1 + (myPlayer?.tokens ?? 0)
      if (prev.length >= maxSlots) return prev
      return [...prev, pos]
    })
  }

  function handleFullSong() {
    socket.emit(EV.REQUEST_FULL_SONG)
  }

  function handleSkipTransition() {
    if (mySkipVoteSubmitted) return
    socket.emit(EV.SKIP_TRANSITION)
    setMySkipVoteSubmitted(true)
    setSkipVotes(v => v + 1)
  }

  if (!room) {
    return (
      <div className="min-h-dvh bg-bg flex items-center justify-center text-muted">
        Loading game…
      </div>
    )
  }

  const clipDuration = room.settings.clipDuration ?? 30
  const totalGuessTime = room.settings.guessTime
  const blockedOnMyTimeline = room.placedTokens
    .filter(t => t.targetPlayerId === myPlayerId)
    .map(t => t.position)
  const tokenPositionsOnActive = room.placedTokens
    .filter(t => t.targetPlayerId === activePlayerId)
    .map(t => t.position)
  const blockedOnActiveTimeline = [
    ...tokenPositionsOnActive,
    ...(stealWindowLockedPos !== null ? [stealWindowLockedPos] : []),
  ]

  // Timer bar values
  const timerFill = timerRunning ? (secondsLeft / totalGuessTime) : 0
  const timerFlashing = secondsLeft <= 5 && timerRunning

  const showPlayButton = activeTrackUri !== null || (!timerRunning && (isMyTurn || isRace))

  return (
    <div className="min-h-dvh bg-bg text-white flex flex-col relative">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] bg-card border border-ng
                        rounded-xl px-5 py-2 text-sm font-bold text-ng shadow-glow-g animate-fadeIn
                        pointer-events-none">
          {toast}
        </div>
      )}

      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="flex items-center gap-2.5 px-4 py-[9px] border-b border-[rgba(0,255,135,.15)]
                         bg-[rgba(8,8,15,.95)] flex-shrink-0">
        <Logo size="sm" />
        <span className="bg-surface border border-border px-2.5 py-0.5 rounded-full text-[11px]
                         font-black font-mono text-gold tracking-[2px]">
          {roomId}
        </span>
        <div className="flex-1" />
        <button
          onClick={() => { stopPlayback().catch(console.error); navigate(`/room/${roomId}`) }}
          className="bg-surface border border-border text-muted px-3 py-[5px] rounded-[7px]
                     text-xs hover:border-ng hover:text-white transition-all"
        >
          ← Room
        </button>
        <button
          onClick={() => { stopPlayback().catch(console.error); socket.emit(EV.LEAVE_ROOM); navigate('/') }}
          className="bg-surface border border-border text-muted px-3 py-[5px] rounded-[7px]
                     text-xs hover:border-danger hover:text-danger transition-all"
        >
          ✕ Exit
        </button>
      </header>

      {/* ── Turn banner ────────────────────────────────────────── */}
      <div className="px-4 py-[6px] text-xs font-bold text-ng border-b border-[rgba(0,255,135,.2)]
                      bg-gradient-to-r from-[rgba(0,255,135,.1)] to-transparent flex-shrink-0">
        {isSpectator
          ? `👁 Spectating — ${activePlayer?.name ?? '…'}'s turn · You'll join next round`
          : isRace
          ? '🏁 Race mode — everyone guesses simultaneously!'
          : isMyTurn
          ? '🎵 YOUR TURN — listen carefully and guess the song!'
          : activePlayer
          ? `🎵 ${activePlayer.name}'s turn — watch and optionally place steal tokens`
          : '⏳ Waiting for next turn…'}
      </div>

      {/* ── 3-column game board ────────────────────────────────── */}
      <div
        className="flex-1 grid gap-3.5 p-3.5 items-start"
        style={{ gridTemplateColumns: '156px 1fr 180px', maxWidth: 1160, margin: '0 auto', width: '100%' }}
      >
        {/* LEFT: Opponents */}
        <PlayerSidebar
          players={room.players}
          myPlayerId={myPlayerId}
          activePlayerId={activePlayerId}
          isRace={isRace}
        />

        {/* CENTER */}
        <div className="flex flex-col gap-3 min-w-0">

          {/* Race leaderboard */}
          {isRace && (
            <RaceLeaderboard
              statuses={room.players.map(p => guessStatuses.get(p.id) ?? {
                playerId: p.id,
                name: p.name,
                songCorrect: null,
                artistCorrect: null,
              })}
              raceWinner={raceWinner}
            />
          )}

          {/* Spectator banner */}
          {isSpectator && (
            <div className="bg-[rgba(0,212,255,.08)] border border-[rgba(0,212,255,.25)] rounded-xl p-6 text-center">
              <div className="text-nb font-bold text-xl mb-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-nb animate-pulse mr-2 align-middle" />
                Spectating — {activePlayer?.name ?? '…'}'s Turn
              </div>
              <div className="text-muted text-sm mb-3">You'll join as a full player on the next turn. Sit tight!</div>
              <div className="flex justify-center gap-2 flex-wrap">
                <span className="bg-[rgba(0,212,255,.1)] border border-[rgba(0,212,255,.2)] px-3 py-1 rounded-full text-xs text-nb">
                  Win goal: {room.settings.winCount} cards
                </span>
                <span className="bg-[rgba(0,212,255,.1)] border border-[rgba(0,212,255,.2)] px-3 py-1 rounded-full text-xs text-nb capitalize">
                  Mode: {room.settings.gameMode}
                </span>
              </div>
            </div>
          )}

          {/* ── Audio section ─────────────────────────────────── */}
          <div className="flex flex-col items-center gap-2.5">
            {/* Album art + EQ */}
            <AlbumArt
              src={room.activeCardId ? (revealedArt.get(room.activeCardId) ?? null) : null}
              revealed={room.activeCardId ? revealedIds.has(room.activeCardId) : false}
              size={152}
              playing={playing}
              showEQ
            />

            {/* Controls */}
            <div className="flex items-center gap-2.5">
              {/* Restart button */}
              <button
                onClick={handleRestart}
                disabled={!activeTrackUri}
                title="Restart clip"
                className="w-10 h-10 rounded-full border-2 border-border bg-surface text-white text-base
                           flex items-center justify-center hover:border-ng hover:shadow-glow-g
                           transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ↺
              </button>

              {/* Play/pause — shown to all players */}
              <button
                onClick={handlePlayPause}
                disabled={!sdkReady || (!showPlayButton)}
                className="w-[50px] h-[50px] rounded-full border-2 border-ng bg-[rgba(0,255,135,.1)] text-ng
                           text-xl flex items-center justify-center shadow-glow-g
                           hover:brightness-110 transition-all
                           disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {playing ? '⏸' : '▶'}
              </button>

              <div className="text-xs text-muted leading-tight">
                <div className="font-bold text-white">Hidden Track</div>
                <div>{clipDuration}s clip</div>
              </div>
            </div>

            {/* Spotify connect prompt when SDK not ready */}
            {!sdkReady && (
              <button
                onClick={async () => {
                  try {
                    await openSpotifyAuthPopup()
                    await initPlaybackSDK()
                    setSdkReady(true)
                  } catch (e) {
                    showToast('Spotify auth failed')
                  }
                }}
                className="px-4 py-1.5 border border-ng text-ng text-xs font-bold rounded-lg
                           hover:bg-[rgba(0,255,135,.1)] transition-all"
              >
                🎵 Connect Spotify to enable audio
              </button>
            )}

            {/* Timer bars */}
            {timerRunning && (
              <div className="w-full max-w-[420px] flex flex-col gap-1.5">
                {/* Song clip timer — counts DOWN, green */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted min-w-[88px]">🎵 Audio clip</span>
                  <div className="flex-1 h-[6px] bg-surface rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-ng"
                      style={{ width: `${(songSecsLeft / clipDuration) * 100}%`, transition: 'width 1s linear' }}
                    />
                  </div>
                  <span className="text-xs font-bold min-w-[34px] text-right text-ng">
                    {Math.floor(songSecsLeft / 60)}:{String(songSecsLeft % 60).padStart(2, '0')}
                  </span>
                </div>
                {/* Guess timer — counts DOWN, blue */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted min-w-[88px]">⏰ Guess time</span>
                  <div className="flex-1 h-[6px] bg-surface rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${timerFlashing ? 'bg-danger flash' : 'bg-nb'}`}
                      style={{ width: `${timerFill * 100}%`, transition: 'width 1s linear' }}
                    />
                  </div>
                  <span className={`text-xs font-bold min-w-[34px] text-right ${timerFlashing ? 'text-danger flash' : ''}`}>
                    {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── Guess panel (active player / race) ─────────────── */}
          {(isMyTurn || isRace) && timerRunning && (
            guessMade && !isRace ? (
              <div className="flex items-center gap-2 bg-surface border border-border rounded-lg px-3 py-2 text-xs">
                <span className="text-ng">✓</span>
                <span className="text-muted">Guess submitted — select a slot and Lock In ↓</span>
              </div>
            ) : isRace && myRaceGaveUp ? (
              <div className="flex items-center gap-2 bg-surface border border-border rounded-lg px-3 py-2 text-xs text-muted">
                <span>🏳️</span>
                <span>You gave up — waiting for others…</span>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <GuessPanel
                  songName={songName}
                  artistName={artistName}
                  onSongName={setSongName}
                  onArtistName={setArtistName}
                  disabled={false}
                  onRaceSubmit={isRace ? () => {
                    socket.emit(EV.RACE_SUBMIT, { songName: songName.trim(), artistName: artistName.trim() })
                    setSongName('')
                    setArtistName('')
                  } : undefined}
                />
                {isRace && (
                  <button
                    onClick={() => {
                      setMyRaceGaveUp(true)
                      socket.emit(EV.RACE_GIVE_UP)
                    }}
                    className="px-3.5 py-2 border-2 border-danger bg-transparent text-danger font-bold
                               text-sm rounded-[10px] hover:bg-[rgba(255,68,102,.1)] transition-all self-start"
                  >
                    Give Up ×
                  </button>
                )}
                {!isRace && (
                  <div className="text-[11px] text-muted">
                    Song &amp; artist optional — select a slot below, then click <strong className="text-ng">Lock In ↓</strong>
                  </div>
                )}
                {/* Own mode: multi-slot capacity indicator */}
                {!isRace && room.settings.gameMode === 'own' && (
                  <div className="text-[11px] text-muted">
                    Select up to {1 + (myPlayer?.tokens ?? 0)} slot{(myPlayer?.tokens ?? 0) !== 1 ? 's' : ''} ·{' '}
                    <span className="text-np font-bold">{selectedPositions.length} selected</span>
                    {(myPlayer?.tokens ?? 0) > 0 && (
                      <span className="text-gold ml-1">· {myPlayer!.tokens} 🪙 token{myPlayer!.tokens !== 1 ? 's' : ''} will be spent for extras</span>
                    )}
                  </div>
                )}
              </div>
            )
          )}

          {/* ── My timeline (active player) ─────────────────────── */}
          {isMyTurn && myPlayer && !isSpectator && (
            <div>
              {/* Hidden chip place prompt */}
              {timerRunning && (
                <div className="flex items-center gap-2.5 justify-center py-1 mb-2">
                  <div className="w-14 h-14 rounded-[9px] bg-gradient-to-br from-[#1a003d] to-[#003d1a]
                                  border-2 border-dashed border-np flex items-center justify-center
                                  text-2xl flex-shrink-0 drop-pulse shadow-glow-p">
                    ❓
                  </div>
                  <div>
                    <div className="text-sm font-bold text-np">Place this card on your timeline</div>
                    <div className="text-[11px] text-muted">Click a slot below · then Lock In ↓</div>
                  </div>
                </div>
              )}

              {/* Steal window UI (active player after lock-in) */}
              {stealWindowActive && (
                <div className="bg-[rgba(180,79,255,.08)] border border-[rgba(180,79,255,.35)] rounded-xl
                                px-4 py-3 flex items-center gap-4 mb-3">
                  <div className="text-[32px] font-black text-np font-mono leading-none">
                    {stealWindowSecsLeft}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-np">🔒 Locked in — rivals are guessing…</div>
                    <div className="text-xs text-muted">Others have {stealWindowSecsLeft}s to pick where they think it belongs.</div>
                  </div>
                </div>
              )}

              <div className="text-[10px] text-muted uppercase tracking-widest mb-1.5 ml-1">Your Timeline</div>
              <Timeline
                cards={myPlayer.timeline}
                revealedIds={revealedIds}
                revealedArt={revealedArt}
                selectedPosition={room.settings.gameMode !== 'own' ? selectedPosition : null}
                selectedPositions={room.settings.gameMode === 'own' ? selectedPositions : undefined}
                onSelect={timerRunning
                  ? room.settings.gameMode === 'own'
                    ? toggleOwnPosition
                    : pos => setSelectedPosition(pos === selectedPosition ? null : pos)
                  : undefined}
                blockedPositions={blockedOnMyTimeline}
                tokenPositions={blockedOnMyTimeline}
              />

              {/* Lock-in area */}
              {timerRunning && (
                <div className="flex flex-col items-center gap-2 w-full mt-6 pt-2.5
                                border-t border-[rgba(0,255,135,.15)] bg-[rgba(0,255,135,.02)]">
                  <span className="text-[11px] text-muted">
                    Select a slot first · guesses optional · give up to discard
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleLockIn}
                      disabled={room.settings.gameMode === 'own'
                        ? selectedPositions.length === 0
                        : selectedPosition === null}
                      className="px-7 py-3 border-none bg-gradient-to-r from-ng to-nb text-black font-extrabold
                                 text-sm rounded-[10px] shadow-glow-g hover:brightness-110 transition-all
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      🔒 Lock In
                    </button>
                    <button
                      onClick={handleGiveUp}
                      className="px-3.5 py-3 border-2 border-danger bg-transparent text-danger font-bold
                                 text-sm rounded-[10px] hover:bg-[rgba(255,68,102,.1)] transition-all"
                    >
                      Give Up ×
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Rival token view (steal mode, not my turn) ───────── */}
          {canStealThisTurn && activePlayer && !rivalLocked && !isSpectator && (
            <div>
              <div className="bg-[rgba(255,215,0,.07)] border border-[rgba(255,215,0,.25)] rounded-lg
                              px-3 py-2 text-xs mb-2 flex items-center gap-2">
                <span className="text-gold font-bold">
                  ⏰ {stealWindowSecsLeft}s left — steal window!
                </span>
                <span className="text-muted">If they placed wrong and your slot is right, you steal it.</span>
              </div>
              {stealWindowLockedPos !== null && (
                <div className="text-[11px] text-muted mb-1 ml-1">
                  🔒 {activePlayer.name} locked here — pick a <strong>different</strong> slot
                </div>
              )}
              <div className="text-[11px] font-bold text-gold mb-1 ml-1">
                🎵 {activePlayer.name}'s Timeline — select a slot to steal:
              </div>
              <Timeline
                cards={activePlayer.timeline}
                revealedIds={revealedIds}
                revealedArt={revealedArt}
                selectedPosition={rivalPosition}
                onSelect={pos => setRivalPosition(pos === rivalPosition ? null : pos)}
                stealMode
                blockedPositions={blockedOnActiveTimeline}
                tokenPositions={tokenPositionsOnActive}
              />
              <div className="flex flex-col items-center gap-2 w-full mt-4 pt-2
                              border-t border-[rgba(255,215,0,.15)]">
                <span className="text-[10px] text-muted">
                  First to lock in correctly wins · 🪙 You have {myPlayer?.tokens ?? 0} tokens
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={handleRivalLockIn}
                    disabled={rivalPosition === null}
                    className="px-6 py-2.5 bg-gradient-to-r from-ng to-nb text-black font-extrabold
                               text-sm rounded-[10px] shadow-glow-g hover:brightness-110 transition-all
                               disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    🪙 Lock In Token
                  </button>
                  <button
                    onClick={() => {
                      socket.emit(EV.PASS_STEAL)
                      setRivalPassed(true)
                      setRivalLocked(true)
                    }}
                    className="px-3.5 py-2.5 border-2 border-danger bg-transparent text-danger
                               font-bold text-sm rounded-[10px] hover:bg-[rgba(255,68,102,.1)] transition-all"
                  >
                    Pass
                  </button>
                </div>
              </div>
            </div>
          )}

          {rivalLocked && (
            <div className="bg-[rgba(0,255,135,.06)] border border-[rgba(0,255,135,.2)] rounded-lg
                            px-4 py-3 text-sm text-ng font-bold text-center">
              {rivalPassed ? '— Passed · waiting for result…' : '🪙 Token placed! Waiting for result…'}
            </div>
          )}

          {/* Watching state (not my turn, no steal option) */}
          {!isMyTurn && !isRace && !isSpectator && (!canStealThisTurn || rivalLocked) && activePlayer && timerRunning && (
            <div className="text-center text-muted text-sm py-4">
              <div className="text-lg mb-1">👂</div>
              Listen to the track — {activePlayer.name} is guessing…
            </div>
          )}
        </div>

        {/* RIGHT: My stats */}
        <div className="flex flex-col gap-2.5">
          {myPlayer && (
            <>
              {/* My timeline progress */}
              <div className="bg-bg border border-border rounded-[9px] p-2.5">
                <div className="text-[10px] text-muted uppercase tracking-widest mb-1.5">My Timeline</div>
                <div className="flex flex-wrap gap-[3px] mb-1.5">
                  {Array.from({ length: room.settings.winCount }).map((_, i) => (
                    <div
                      key={i}
                      className={`w-[22px] h-[22px] rounded-[4px] ${
                        i < myPlayer.timeline.length ? 'bg-ng' : 'bg-surface border border-border'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-[11px] text-muted mb-1.5">
                  {myPlayer.timeline.length} / {room.settings.winCount} cards to win
                </div>
                <div className="h-[5px] bg-surface rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-ng to-nb"
                    style={{ width: `${(myPlayer.timeline.length / room.settings.winCount) * 100}%` }}
                  />
                </div>
              </div>

              {/* Tokens — not shown in race mode */}
              {!isRace && (
                <div className="bg-bg border border-border rounded-[9px] p-2.5">
                  <div className="text-base font-bold text-gold">🪙 {myPlayer.tokens} tokens</div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {room.settings.gameMode === 'steal' ? 'Use to steal opponent cards' :
                     'Use for extra placement attempts'}
                  </div>
                </div>
              )}

              {/* Turn order */}
              <div className="bg-bg border border-border rounded-[9px] p-2.5">
                <div className="text-[10px] text-muted uppercase tracking-widest mb-1.5">Turn Order</div>
                {room.players.filter(p => !p.isSpectator).map((p, i) => {
                  const isCurrent = room.players.findIndex(rp => rp.id === p.id) === room.currentPlayerIndex
                  const isMe = p.id === myPlayerId
                  return (
                    <div key={p.id} className={`text-xs py-[2px] ${
                      isCurrent ? 'text-ng font-bold' : 'text-muted'
                    }`}>
                      {isCurrent ? '▶ ' : '→ '}{p.name}{isMe ? ' (you)' : ''}
                    </div>
                  )
                })}
                {room.players.filter(p => p.isSpectator).map(p => (
                  <div key={p.id} className="text-xs py-[2px] text-muted opacity-60">
                    👁 {p.name} (spectating)
                  </div>
                ))}
              </div>

              {/* Last guess result badge */}
              {lastGuessResult && isMyTurn && (
                <div className={`rounded-[9px] p-2.5 border text-xs font-bold ${
                  lastGuessResult.correct
                    ? 'bg-[rgba(0,255,135,.08)] border-[rgba(0,255,135,.3)] text-ng'
                    : 'bg-[rgba(255,68,102,.08)] border-[rgba(255,68,102,.3)] text-danger'
                }`}>
                  {lastGuessResult.field === 'both' && '✓ Song + Artist correct! +2 tokens'}
                  {lastGuessResult.field === 'name' && '✓ Song name correct! +1 token'}
                  {lastGuessResult.field === 'artist' && '✓ Artist correct! +1 token'}
                  {!lastGuessResult.field && '✗ Neither correct'}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Result dialog overlay ───────────────────────────────── */}
      {transitionData && (
        <ResultDialog
          data={transitionData}
          players={room.players}
          myPlayerId={myPlayerId}
          myStealWon={myStealWon}
          myTokenPlaced={myTokenPlaced}
          wasBeatenToPunch={wasBeatenToPunch}
          lastGuessResult={lastGuessResult}
          secondsLeft={transitionSecsLeft}
          isFullSongPlaying={isFullSongPlaying}
          isRace={isRace}
          skipVotes={skipVotes}
          totalSkipPlayers={totalSkipPlayers}
          mySkipVoteSubmitted={mySkipVoteSubmitted}
          onFullSong={handleFullSong}
          onSkip={handleSkipTransition}
        />
      )}
    </div>
  )
}
