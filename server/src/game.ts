import { Server, Socket } from 'socket.io'
import {
  Room,
  Player,
  Track,
  EV,
  SubmitGuessPayload,
  PlaceCardPayload,
  UseTokenPayload,
  RaceSubmitPayload,
  SkipVoteUpdatedPayload,
} from '@spotbeat/types'
import { deleteRoom, toClientView } from './rooms'
import { startTimer, startTick, clearTimer, clearTick, startTransitionTimer, clearTransitionTimer, startStealWindowTimer, clearStealWindowTimer } from './timer'
import { isValidPlacement, matchesName, matchesArtist } from './validation'

// Stores the card from the last placement for full-song playback during transition
const pendingTransitionCards = new Map<string, Track>()

// Stores the active player id at the moment of lock-in for steal window resolution
const pendingStealActivePlayer = new Map<string, string>()

// Stores the card being contested during the steal window
const pendingStealCard = new Map<string, Track>()

// Tracks which rivals have explicitly passed during the steal window
const stealWindowPassed = new Map<string, Set<string>>()

// Tracks which players gave up in race mode this round
const raceGaveUpPlayers = new Map<string, Set<string>>()

// Tracks which players voted to skip the transition
const skipTransitionVoters = new Map<string, Set<string>>()

// ── Helpers ────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function emitRoomUpdated(room: Room, io: Server): void {
  for (const player of room.players) {
    io.to(player.socketId).emit(EV.ROOM_UPDATED, {
      room: toClientView(room, player.id),
    })
  }
}

function insertSorted(timeline: Track[], card: Track, position: number): void {
  timeline.splice(position, 0, card)
  timeline.sort((a, b) => a.year - b.year)
}

function mostCardsWinner(room: Room): string {
  let best: Player = room.players[0]
  for (const player of room.players) {
    if (player.timeline.length > best.timeline.length) {
      best = player
    }
  }
  return best.id
}

// ── Transition delay before next turn ─────────────────────────────

const TRANSITION_SECONDS = 10

function startTransitionAndDelay(
  room: Room,
  io: Server,
  card: Track,
  placementCorrect: boolean,
  cardOwnerId: string | null,
  activePlayerId: string,
  discardReason?: 'timeout' | 'wrong' | 'gave-up'
): void {
  pendingTransitionCards.set(room.id, card)
  skipTransitionVoters.set(room.id, new Set())

  const nextIdx = (room.currentPlayerIndex + 1) % room.players.length
  const nextPlayer = room.players[nextIdx]

  io.to(room.id).emit(EV.TRANSITION_START, {
    card,
    placementCorrect,
    nameCorrect: room.lastGuessResult?.nameCorrect ?? null,
    artistCorrect: room.lastGuessResult?.artistCorrect ?? null,
    cardOwnerId,
    activePlayerId,
    nextPlayerId: nextPlayer?.id ?? null,
    nextPlayerName: nextPlayer?.name ?? '',
    transitionSeconds: TRANSITION_SECONDS,
    discardReason,
  })

  startTransitionTimer(room.id, TRANSITION_SECONDS, () => {
    pendingTransitionCards.delete(room.id)
    endTurn(room, io)
  })
}

// ── End game ───────────────────────────────────────────────────────

export function endGame(room: Room, io: Server, winnerId: string): void {
  room.phase = 'finished'
  clearTransitionTimer(room.id)
  clearStealWindowTimer(room.id)
  pendingTransitionCards.delete(room.id)
  pendingStealActivePlayer.delete(room.id)
  pendingStealCard.delete(room.id)
  stealWindowPassed.delete(room.id)
  raceGaveUpPlayers.delete(room.id)
  skipTransitionVoters.delete(room.id)
  io.to(room.id).emit(EV.GAME_OVER, { winnerId, players: room.players })
  setTimeout(() => deleteRoom(room.id), 10 * 60 * 1000)
}

// ── End turn ──────────────────────────────────────────────────────

export function endTurn(room: Room, io: Server): void {
  clearTimer(room.id)
  clearTick(room.id)
  clearTransitionTimer(room.id)
  clearStealWindowTimer(room.id)
  pendingTransitionCards.delete(room.id)
  pendingStealActivePlayer.delete(room.id)
  pendingStealCard.delete(room.id)
  stealWindowPassed.delete(room.id)
  raceGaveUpPlayers.delete(room.id)
  skipTransitionVoters.delete(room.id)
  io.to(room.id).emit(EV.PLAYBACK_COMMAND, { action: 'stop', trackUri: '' })
  room.currentPlayerIndex = (room.currentPlayerIndex + 1) % room.players.length
  startTurn(room, io)
}

// ── Start turn ────────────────────────────────────────────────────

export function startTurn(room: Room, io: Server): void {
  // Convert any spectators to full players at the start of a new turn
  let spectatorsJoined = false
  const newStartCards: Track[] = []
  for (const player of room.players) {
    if (player.isSpectator) {
      player.isSpectator = false
      player.tokens = 2
      const startCard = room.deck.pop()
      if (startCard) {
        player.timeline.push(startCard)
        player.timeline.sort((a, b) => a.year - b.year)
        newStartCards.push(startCard)
      }
      spectatorsJoined = true
    }
  }

  room.placedTokens = []
  room.activePlayerGuessPosition = null
  room.timerEndsAt = null
  room.lastGuessResult = null

  room.activeCard = room.deck.pop() ?? null

  if (!room.activeCard) {
    endGame(room, io, mostCardsWinner(room))
    return
  }

  const turnPlayerId =
    room.settings.gameMode === 'race'
      ? null
      : room.players[room.currentPlayerIndex]?.id ?? null

  io.to(room.id).emit(EV.TURN_STARTED, { playerId: turnPlayerId })

  emitRoomUpdated(room, io)

  // Reveal album art for starting cards given to newly-joined players
  for (const card of newStartCards) {
    io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })
  }
}

// ── Start game ────────────────────────────────────────────────────

export function startGame(room: Room, io: Server): void {
  room.deck = shuffle(room.playlist)

  // Deal 1 starting card to each player
  for (const player of room.players) {
    const card = room.deck.pop()
    if (card) {
      player.timeline.push(card)
      player.timeline.sort((a, b) => a.year - b.year)
    }
  }

  room.phase = 'playing'
  room.currentPlayerIndex = 0

  io.to(room.id).emit(EV.GAME_STARTED)

  // Reveal starting cards' album art to all clients
  for (const player of room.players) {
    for (const card of player.timeline) {
      io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })
    }
  }

  startTurn(room, io)
}

// ── Request play ──────────────────────────────────────────────────

export function handleRequestPlay(room: Room, io: Server, socket: Socket): void {
  if (!room.activeCard) return
  if (room.timerEndsAt !== null) return  // Timer already running — ignore duplicate

  if (room.settings.gameMode === 'race') {
    const player = room.players.find(p => p.socketId === socket.id)
    if (!player || player.isSpectator) return
  } else {
    const activePlayer = room.players[room.currentPlayerIndex]
    if (!activePlayer || activePlayer.socketId !== socket.id) return
  }

  const endsAt = startTimer(room.id, room.settings.guessTime, () => {
    // Time ran out — discard the active card and show result dialog
    clearTick(room.id)
    const ap = room.players[room.currentPlayerIndex]
    if (!ap || !room.activeCard) { endTurn(room, io); return }
    const discarded = room.activeCard
    room.activeCard = null
    room.discardPile.push(discarded)
    io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card: discarded })
    startTransitionAndDelay(room, io, discarded, false, null, ap.id, 'timeout')
  })
  room.timerEndsAt = endsAt

  io.to(room.id).emit(EV.PLAYBACK_COMMAND, {
    action: 'play',
    trackUri: room.activeCard.uri,
  })

  startTick(room.id, endsAt, (secondsLeft) => {
    io.to(room.id).emit(EV.TIMER_TICK, { secondsLeft })
  })
}

// ── Race submit ───────────────────────────────────────────────────

export function handleRaceSubmit(
  room: Room,
  io: Server,
  socket: Socket,
  payload: RaceSubmitPayload
): void {
  if (!room.activeCard) return

  const player = room.players.find((p) => p.socketId === socket.id)
  if (!player) return

  const nameMatch = matchesName(payload.songName, room.activeCard)
  const artistMatch = matchesArtist(payload.artistName, room.activeCard)

  if (nameMatch && artistMatch) {
    const card = room.activeCard
    room.activeCard = null
    clearTimer(room.id)
    clearTick(room.id)

    insertSorted(player.timeline, card, player.timeline.length)

    io.to(room.id).emit(EV.RACE_WINNER, {
      winnerId: player.id,
      winnerName: player.name,
      card,
    })
    io.to(room.id).emit(EV.ALBUM_ART_REVEAL, {
      trackId: card.id,
      albumArtUrl: card.albumArtUrl,
    })

    if (player.timeline.length >= room.settings.winCount) {
      endGame(room, io, player.id)
    } else {
      startTransitionAndDelay(room, io, card, true, player.id, player.id)
    }
  } else {
    socket.emit(EV.GUESS_RESULT, {
      correct: false,
      field: null,
      tokenGranted: false,
    })
  }
}

// ── Race give up ──────────────────────────────────────────────────

export function handleRaceGiveUp(room: Room, io: Server, socket: Socket): void {
  if (room.settings.gameMode !== 'race') return
  if (!room.activeCard) return

  const player = room.players.find(p => p.socketId === socket.id)
  if (!player || player.isSpectator) return

  if (!raceGaveUpPlayers.has(room.id)) raceGaveUpPlayers.set(room.id, new Set())
  const gaveUp = raceGaveUpPlayers.get(room.id)!
  gaveUp.add(player.id)

  const eligible = room.players.filter(p => !p.isSpectator)
  if (eligible.every(p => gaveUp.has(p.id))) {
    clearTimer(room.id)
    clearTick(room.id)
    const discarded = room.activeCard
    room.activeCard = null
    room.discardPile.push(discarded)
    raceGaveUpPlayers.delete(room.id)
    io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card: discarded })
    startTransitionAndDelay(room, io, discarded, false, null, '', 'gave-up')
  }
}

// ── Submit guess ──────────────────────────────────────────────────

export function handleSubmitGuess(
  room: Room,
  io: Server,
  socket: Socket,
  payload: SubmitGuessPayload
): void {
  if (room.settings.gameMode === 'race') {
    handleRaceSubmit(room, io, socket, payload)
    return
  }

  const player = room.players.find((p) => p.socketId === socket.id)
  if (!player || !room.activeCard) return

  const nameMatch = matchesName(payload.songName, room.activeCard)
  const artistMatch = matchesArtist(payload.artistName, room.activeCard)

  // Store for transition overlay display
  room.lastGuessResult = { nameCorrect: nameMatch, artistCorrect: artistMatch }

  let tokensEarned = 0
  if (room.settings.tokenAwardMode === 'per-field') {
    tokensEarned = (nameMatch ? 1 : 0) + (artistMatch ? 1 : 0)
  } else {
    tokensEarned = nameMatch && artistMatch ? 1 : 0
  }

  player.tokens += tokensEarned

  const field =
    nameMatch && artistMatch
      ? 'both'
      : nameMatch
      ? 'name'
      : artistMatch
      ? 'artist'
      : null

  socket.emit(EV.GUESS_RESULT, {
    correct: field !== null,
    field,
    tokenGranted: tokensEarned > 0,
  })
}

// ── Place card ────────────────────────────────────────────────────

export function handlePlaceCard(
  room: Room,
  io: Server,
  socket: Socket,
  payload: PlaceCardPayload
): void {
  const activePlayer = room.players[room.currentPlayerIndex]
  if (!activePlayer || activePlayer.socketId !== socket.id) return
  if (!room.activeCard) return

  const card = room.activeCard

  if (room.settings.gameMode === 'steal') {
    room.activePlayerGuessPosition = payload.position
    clearTimer(room.id)
    clearTick(room.id)
    room.activeCard = null

    const eligibleRivals = room.players.filter(
      p => p.id !== activePlayer.id && !p.isSpectator && p.tokens > 0
    )

    if (eligibleRivals.length === 0) {
      // Nobody can steal — skip the window entirely
      resolveSteal(room, io, card, activePlayer)
      return
    }

    pendingStealActivePlayer.set(room.id, activePlayer.id)
    pendingStealCard.set(room.id, card)
    stealWindowPassed.set(room.id, new Set())

    io.to(room.id).emit(EV.STEAL_WINDOW_START, {
      secondsLeft: room.settings.stealTime,
      lockedPosition: payload.position,
    })
    startStealWindowTimer(room.id, room.settings.stealTime, () => {
      if (!pendingStealActivePlayer.has(room.id)) return
      const pendingCard = pendingStealCard.get(room.id)
      const ap = room.players[room.currentPlayerIndex]
      if (!pendingCard || !ap) return
      pendingStealActivePlayer.delete(room.id)
      pendingStealCard.delete(room.id)
      stealWindowPassed.delete(room.id)
      resolveSteal(room, io, pendingCard, ap)
    })
    return
  }

  if (room.settings.gameMode === 'own') {
    // Multi-guess: client sends all selected positions at once
    const positions = (payload.positions && payload.positions.length > 0)
      ? payload.positions
      : [payload.position]

    if (positions.length === 1 && positions[0] === -1) {
      // Give up
      const discardedCard = room.activeCard!
      room.activeCard = null
      clearTimer(room.id)
      clearTick(room.id)
      room.discardPile.push(discardedCard)
      io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card: discardedCard })
      startTransitionAndDelay(room, io, discardedCard, false, null, activePlayer.id, 'gave-up')
      return
    }

    const extraCount = positions.length - 1
    if (extraCount > activePlayer.tokens) {
      socket.emit(EV.PLACEMENT_RESULT, { correct: false, card })
      return
    }

    activePlayer.tokens -= extraCount
    room.activeCard = null
    clearTimer(room.id)
    clearTick(room.id)

    const correctPos = positions.find(pos => isValidPlacement(activePlayer.timeline, card, pos))

    if (correctPos !== undefined) {
      insertSorted(activePlayer.timeline, card, activePlayer.timeline.length)
      io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: true, card })
      io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })
      if (activePlayer.timeline.length >= room.settings.winCount) {
        endGame(room, io, activePlayer.id)
      } else {
        startTransitionAndDelay(room, io, card, true, activePlayer.id, activePlayer.id)
      }
    } else {
      room.discardPile.push(card)
      io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card })
      startTransitionAndDelay(room, io, card, false, null, activePlayer.id, 'wrong')
    }
    return
  }

  const valid = isValidPlacement(activePlayer.timeline, card, payload.position)

  if (valid) {
    room.activeCard = null
    clearTimer(room.id)
    clearTick(room.id)
    insertSorted(activePlayer.timeline, card, activePlayer.timeline.length)
    io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: true, card })
    io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })
    if (activePlayer.timeline.length >= room.settings.winCount) {
      endGame(room, io, activePlayer.id)
    } else {
      startTransitionAndDelay(room, io, card, true, activePlayer.id, activePlayer.id)
    }
  } else {
    const discardReason = payload.position === -1 ? 'gave-up' as const : 'wrong' as const
    const discardedCard = room.activeCard!
    room.discardPile.push(discardedCard)
    room.activeCard = null
    clearTimer(room.id)
    clearTick(room.id)
    io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card: discardedCard })
    startTransitionAndDelay(room, io, discardedCard, false, null, activePlayer.id, discardReason)
  }
}

// ── Resolve steal (called after steal window expires) ─────────────

function resolveSteal(room: Room, io: Server, card: Track, activePlayer: Player): void {
  const activeCorrect = isValidPlacement(activePlayer.timeline, card, room.activePlayerGuessPosition!)

  if (activeCorrect) {
    // Active player placed correctly — they keep the card, no steal possible
    insertSorted(activePlayer.timeline, card, activePlayer.timeline.length)
    io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: true, card })
    io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })
    if (activePlayer.timeline.length >= room.settings.winCount) {
      endGame(room, io, activePlayer.id)
    } else {
      startTransitionAndDelay(room, io, card, true, activePlayer.id, activePlayer.id)
    }
    return
  }

  // Active player placed wrong — check if any rival's token is at a year-valid position
  const stealToken = room.placedTokens.find(
    (t) => t.targetPlayerId === activePlayer.id &&
           isValidPlacement(activePlayer.timeline, card, t.position)
  )

  if (stealToken) {
    const stealer = room.players.find((p) => p.id === stealToken.playerId)
    if (stealer) {
      insertSorted(stealer.timeline, card, stealer.timeline.length)
      io.to(stealer.socketId).emit(EV.TOKEN_RESULT, { success: true, stolenCard: card })
      io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card })
      io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })
      if (stealer.timeline.length >= room.settings.winCount) {
        endGame(room, io, stealer.id)
      } else {
        startTransitionAndDelay(room, io, card, false, stealer.id, activePlayer.id)
      }
      return
    }
  }

  // Nobody placed correctly — discard
  room.discardPile.push(card)
  io.to(room.id).emit(EV.PLACEMENT_RESULT, { correct: false, card })
  startTransitionAndDelay(room, io, card, false, null, activePlayer.id, 'wrong')
}

// ── Steal window early close ──────────────────────────────────────

function closeStealWindowNow(room: Room, io: Server, card: Track, activePlayer: Player): void {
  clearStealWindowTimer(room.id)
  pendingStealActivePlayer.delete(room.id)
  pendingStealCard.delete(room.id)
  stealWindowPassed.delete(room.id)
  resolveSteal(room, io, card, activePlayer)
}

export function tryCloseStealWindowEarly(room: Room, io: Server): void {
  if (!pendingStealActivePlayer.has(room.id)) return
  const activePlayer = room.players[room.currentPlayerIndex]
  const card = pendingStealCard.get(room.id)
  if (!activePlayer || !card) return

  const passed = stealWindowPassed.get(room.id) ?? new Set<string>()
  const rivals = room.players.filter(p => p.id !== activePlayer.id && !p.isSpectator)

  const allDone = rivals.length === 0 || rivals.every(p =>
    p.tokens <= 0 ||
    room.placedTokens.some(t => t.playerId === p.id && t.targetPlayerId === activePlayer.id) ||
    passed.has(p.id)
  )

  if (allDone) closeStealWindowNow(room, io, card, activePlayer)
}

export function handlePassSteal(room: Room, io: Server, socket: Socket): void {
  if (!pendingStealActivePlayer.has(room.id)) return
  const player = room.players.find(p => p.socketId === socket.id)
  if (!player) return
  const activePlayer = room.players[room.currentPlayerIndex]
  if (!activePlayer || player.id === activePlayer.id) return

  stealWindowPassed.get(room.id)?.add(player.id)
  tryCloseStealWindowEarly(room, io)
}

// ── Use token ─────────────────────────────────────────────────────

export function handleUseToken(
  room: Room,
  io: Server,
  socket: Socket,
  payload: UseTokenPayload
): void {
  const player = room.players.find((p) => p.socketId === socket.id)
  if (!player) return

  const activePlayer = room.players[room.currentPlayerIndex]

  if (room.settings.gameMode === 'own') {
    // Tokens are now spent implicitly during multi-guess placement
    socket.emit(EV.TOKEN_RESULT, { success: false })
    return
  }

  if (room.settings.gameMode === 'steal') {
    if (payload.targetPlayerId !== activePlayer.id) {
      socket.emit(EV.TOKEN_RESULT, { success: false })
      return
    }
    // Only allow token placement during the steal window (after active player locks in)
    if (!pendingStealActivePlayer.has(room.id)) {
      socket.emit(EV.TOKEN_RESULT, { success: false })
      return
    }
    // Block rivals from mirroring the active player's locked slot
    if (payload.position === room.activePlayerGuessPosition) {
      socket.emit(EV.TOKEN_RESULT, { success: false })
      return
    }
  }

  if (player.tokens <= 0) {
    socket.emit(EV.TOKEN_RESULT, { success: false })
    return
  }

  const duplicate = room.placedTokens.some(
    (t) =>
      t.targetPlayerId === payload.targetPlayerId &&
      t.position === payload.position
  )
  if (duplicate) {
    socket.emit(EV.TOKEN_RESULT, { success: false, reason: 'duplicate' })
    return
  }

  player.tokens -= 1
  room.placedTokens.push({
    playerId: player.id,
    position: payload.position,
    targetPlayerId: payload.targetPlayerId,
  })

  socket.emit(EV.TOKEN_RESULT, { success: true })
  emitRoomUpdated(room, io)

  if (room.settings.gameMode === 'steal') tryCloseStealWindowEarly(room, io)
}

// ── Request full song ─────────────────────────────────────────────

export function handleRequestFullSong(room: Room, io: Server): void {
  const card = pendingTransitionCards.get(room.id)
  if (!card) return

  clearTransitionTimer(room.id)

  io.to(room.id).emit(EV.PLAYBACK_COMMAND, { action: 'play', trackUri: card.uri })
  io.to(room.id).emit(EV.FULL_SONG_PLAYING, {})

  // Safety timeout — if no one skips, advance after 5 minutes
  startTransitionTimer(room.id, 300, () => {
    pendingTransitionCards.delete(room.id)
    endTurn(room, io)
  })
}

// ── Skip transition (vote — all non-spectators must vote) ─────────

export function handleSkipTransition(room: Room, io: Server, socket: Socket): void {
  if (!pendingTransitionCards.has(room.id)) return

  const player = room.players.find(p => p.socketId === socket.id)
  if (!player) return

  const voters = skipTransitionVoters.get(room.id)!
  voters.add(player.id)

  const eligible = room.players.filter(p => !p.isSpectator)
  const votes = voters.size
  const total = eligible.length

  const payload: SkipVoteUpdatedPayload = { votes, total }
  io.to(room.id).emit(EV.SKIP_VOTE_UPDATED, payload)

  if (votes >= total) {
    clearTransitionTimer(room.id)
    pendingTransitionCards.delete(room.id)
    skipTransitionVoters.delete(room.id)
    endTurn(room, io)
  }
}
