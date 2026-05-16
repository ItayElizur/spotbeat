import 'dotenv/config'
import { randomUUID } from 'crypto'
import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'

import {
  EV,
  JoinRoomPayload,
  LoadPlaylistPayload,
  UpdateSettingsPayload,
  SubmitGuessPayload,
  PlaceCardPayload,
  UseTokenPayload,
  RaceSubmitPayload,
  KickPlayerPayload,
  Room,
  Player,
} from '@spotbeat/types'

import {
  createRoom,
  getRoom,
  deleteRoom,
  findRoomBySocketId,
  toClientView,
} from './rooms'
import { fetchPlaylistTracks } from './spotify'
import * as game from './game'

// ── Express setup ─────────────────────────────────────────────────

const app = express()
app.use(cors())
app.use(express.json())

const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: { origin: ['http://localhost:5173', 'http://127.0.0.1:5173'], methods: ['GET', 'POST'] },
})

// ── Helpers ────────────────────────────────────────────────────────

function isHost(room: Room, socketId: string): boolean {
  const player = room.players.find((p) => p.socketId === socketId)
  return player?.isHost === true
}

function emitRoomUpdated(room: Room): void {
  for (const player of room.players) {
    io.to(player.socketId).emit(EV.ROOM_UPDATED, {
      room: toClientView(room, player.id),
    })
  }
}

// Remove a player from their room, adjusting currentPlayerIndex correctly.
// Returns whether the room was deleted and whether it was the active player's turn.
function removePlayerFromRoom(
  socketId: string,
  room: Room
): { deleted: boolean; wasActiveTurn: boolean } {
  const removedIndex = room.players.findIndex(p => p.socketId === socketId)
  if (removedIndex === -1) return { deleted: false, wasActiveTurn: false }

  const wasActiveTurn =
    room.phase === 'playing' && removedIndex === room.currentPlayerIndex

  room.players = room.players.filter(p => p.socketId !== socketId)

  if (room.players.length === 0) {
    deleteRoom(room.id)
    return { deleted: true, wasActiveTurn }
  }

  if (!room.players.some(p => p.isHost)) {
    room.players[0].isHost = true
    room.hostId = room.players[0].id
  }

  const newLength = room.players.length
  if (wasActiveTurn) {
    // endTurn will increment — set so it lands on the correct next player
    room.currentPlayerIndex = (removedIndex + newLength - 1) % newLength
  } else if (removedIndex < room.currentPlayerIndex) {
    room.currentPlayerIndex--
  }

  return { deleted: false, wasActiveTurn }
}

// Remove socket from any existing room (prevents findRoomBySocketId collisions)
function leaveExistingRoom(socketId: string): void {
  const existing = findRoomBySocketId(socketId)
  if (!existing) return
  io.sockets.sockets.get(socketId)?.leave(existing.id)
  const { deleted } = removePlayerFromRoom(socketId, existing)
  if (!deleted) emitRoomUpdated(existing)
}

// ── Socket handlers ───────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('client connected:', socket.id)

  // ── CREATE_ROOM ───────────────────────────────────────────────
  socket.on(EV.CREATE_ROOM, ({ playerName }: { playerName: string }) => {
    leaveExistingRoom(socket.id)
    const room = createRoom(socket.id, playerName)
    socket.join(room.id)
    socket.emit(EV.ROOM_UPDATED, {
      room: toClientView(room, room.hostId),
    })
    console.log(`Room ${room.id} created by ${playerName}`)
  })

  // ── JOIN_ROOM ─────────────────────────────────────────────────
  socket.on(EV.JOIN_ROOM, (payload: JoinRoomPayload) => {
    const room = getRoom(payload.roomId.toUpperCase())
    if (!room) {
      socket.emit('join-room-error', { message: 'Room not found' })
      return
    }

    leaveExistingRoom(socket.id)

    const playerId = randomUUID()

    if (room.phase !== 'lobby') {
      // Mid-game join as spectator
      const spectator: Player = {
        id: playerId,
        socketId: socket.id,
        name: payload.playerName,
        timeline: [],
        tokens: 0,
        isHost: false,
        isSpectator: true,
      }
      room.players.push(spectator)
      socket.join(room.id)
      socket.emit(EV.ROOM_UPDATED, { room: toClientView(room, playerId) })
      io.to(room.id).emit(EV.SPECTATOR_JOINED, { name: payload.playerName })
      console.log(`${payload.playerName} joined room ${room.id} as spectator`)
      return
    }

    const newPlayer: Player = {
      id: playerId,
      socketId: socket.id,
      name: payload.playerName,
      timeline: [],
      tokens: 2,
      isHost: false,
    }

    room.players.push(newPlayer)
    socket.join(room.id)
    emitRoomUpdated(room)
    console.log(`${payload.playerName} joined room ${room.id}`)
  })

  // ── LOAD_PLAYLIST ─────────────────────────────────────────────
  socket.on(EV.LOAD_PLAYLIST, async (payload: LoadPlaylistPayload) => {
    console.log(`LOAD_PLAYLIST from ${socket.id}, url=${payload.playlistUrl}, hasToken=${!!payload.accessToken}`)
    const room = findRoomBySocketId(socket.id)
    if (!room) { console.warn('LOAD_PLAYLIST: room not found for socket', socket.id); return }
    if (!isHost(room, socket.id)) { console.warn('LOAD_PLAYLIST: not host', socket.id); return }

    try {
      // Prefer client-fetched tracks (bypasses server-side Development Mode restrictions)
      const tracks = payload.tracks?.length
        ? payload.tracks
        : await fetchPlaylistTracks(payload.playlistUrl, payload.accessToken)
      room.playlist = tracks
      room.deck = [...tracks]
      emitRoomUpdated(room)
      console.log(`Room ${room.id}: loaded ${tracks.length} tracks (source: ${payload.tracks?.length ? 'client' : 'server'})`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('Failed to load playlist:', msg)
      socket.emit('load-playlist-error', { message: msg })
    }
  })

  // ── UPDATE_SETTINGS ───────────────────────────────────────────
  socket.on(EV.UPDATE_SETTINGS, (payload: UpdateSettingsPayload) => {
    const room = findRoomBySocketId(socket.id)
    if (!room || !isHost(room, socket.id)) return
    room.settings = { ...room.settings, ...payload.settings }
    emitRoomUpdated(room)
  })

  // ── START_GAME ────────────────────────────────────────────────
  socket.on(EV.START_GAME, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room || !isHost(room, socket.id)) return
    if (room.playlist.length === 0) {
      socket.emit('error', { message: 'Load a playlist first' })
      return
    }
    if (room.playlist.length < room.players.length + 2) {
      socket.emit('error', { message: 'Not enough tracks in playlist' })
      return
    }
    game.startGame(room, io)
  })

  // ── REQUEST_PLAY ──────────────────────────────────────────────
  socket.on(EV.REQUEST_PLAY, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleRequestPlay(room, io, socket)
  })

  // ── SUBMIT_GUESS ──────────────────────────────────────────────
  socket.on(EV.SUBMIT_GUESS, (payload: SubmitGuessPayload) => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleSubmitGuess(room, io, socket, payload)
  })

  // ── PLACE_CARD ────────────────────────────────────────────────
  socket.on(EV.PLACE_CARD, (payload: PlaceCardPayload) => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handlePlaceCard(room, io, socket, payload)
  })

  // ── USE_TOKEN ─────────────────────────────────────────────────
  socket.on(EV.USE_TOKEN, (payload: UseTokenPayload) => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleUseToken(room, io, socket, payload)
  })

  // ── RACE_SUBMIT ───────────────────────────────────────────────
  socket.on(EV.RACE_SUBMIT, (payload: RaceSubmitPayload) => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleRaceSubmit(room, io, socket, payload)
  })

  // ── REQUEST_FULL_SONG ─────────────────────────────────────────
  socket.on(EV.REQUEST_FULL_SONG, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleRequestFullSong(room, io)
  })

  // ── SKIP_TRANSITION ───────────────────────────────────────────
  socket.on(EV.SKIP_TRANSITION, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleSkipTransition(room, io, socket)
  })

  // ── RACE_GIVE_UP ──────────────────────────────────────────────
  socket.on(EV.RACE_GIVE_UP, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handleRaceGiveUp(room, io, socket)
  })

  // ── KICK_PLAYER ───────────────────────────────────────────────
  socket.on(EV.KICK_PLAYER, ({ playerId }: KickPlayerPayload) => {
    const room = findRoomBySocketId(socket.id)
    if (!room || !isHost(room, socket.id)) return
    const kicked = room.players.find((p) => p.id === playerId)
    if (!kicked || kicked.isHost) return
    io.sockets.sockets.get(kicked.socketId)?.emit(EV.KICKED)
    io.sockets.sockets.get(kicked.socketId)?.leave(room.id)
    const { deleted, wasActiveTurn } = removePlayerFromRoom(kicked.socketId, room)
    if (deleted) return
    if (wasActiveTurn) {
      game.endTurn(room, io)
    } else {
      game.tryCloseStealWindowEarly(room, io)
      emitRoomUpdated(room)
    }
  })

  // ── LEAVE_ROOM ────────────────────────────────────────────────
  socket.on(EV.LEAVE_ROOM, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room) return
    io.sockets.sockets.get(socket.id)?.leave(room.id)
    const { deleted, wasActiveTurn } = removePlayerFromRoom(socket.id, room)
    if (deleted) return
    if (wasActiveTurn) {
      game.endTurn(room, io)
    } else {
      game.tryCloseStealWindowEarly(room, io)
      emitRoomUpdated(room)
    }
  })

  // ── PASS_STEAL ────────────────────────────────────────────────
  socket.on(EV.PASS_STEAL, () => {
    const room = findRoomBySocketId(socket.id)
    if (!room || room.phase !== 'playing') return
    game.handlePassSteal(room, io, socket)
  })

  // ── DISCONNECT ─────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log('client disconnected:', socket.id)

    const room = findRoomBySocketId(socket.id)
    if (!room) return

    const { deleted, wasActiveTurn } = removePlayerFromRoom(socket.id, room)
    if (deleted) return

    if (wasActiveTurn) {
      game.endTurn(room, io)
    } else {
      game.tryCloseStealWindowEarly(room, io)
      emitRoomUpdated(room)
    }
  })
})

// ── Health check ───────────────────────────────────────────────────

app.get('/health', (_req, res) => res.json({ ok: true }))

// ── Start server ───────────────────────────────────────────────────

const PORT = process.env.PORT ?? 3001
httpServer.listen(PORT, () => {
  console.log(`SpotBeat server listening on :${PORT}`)
})
