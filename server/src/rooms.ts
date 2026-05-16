import { randomUUID } from 'crypto'
import { Room, Player, RoomClientView, GameSettings } from '@spotbeat/types'

const rooms = new Map<string, Room>()

const ROOM_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // excludes I and O

function generateRoomId(): string {
  let id: string
  do {
    id = Array.from({ length: 4 }, () =>
      ROOM_ID_CHARS[Math.floor(Math.random() * ROOM_ID_CHARS.length)]
    ).join('')
  } while (rooms.has(id))
  return id
}

export function createRoom(hostSocketId: string, hostName: string): Room {
  const id = generateRoomId()
  const hostId = randomUUID()

  const host: Player = {
    id: hostId,
    socketId: hostSocketId,
    name: hostName,
    timeline: [],
    tokens: 2,
    isHost: true,
  }

  const defaultSettings: GameSettings = {
    guessTime: 60,
    clipDuration: 30,
    winCount: 10,
    gameMode: 'steal',
    tokenAwardMode: 'per-field',
    stealTime: 15,
  }

  const room: Room = {
    id,
    hostId,
    players: [host],
    playlist: [],
    deck: [],
    discardPile: [],
    settings: defaultSettings,
    phase: 'lobby',
    currentPlayerIndex: 0,
    activeCard: null,
    timerEndsAt: null,
    placedTokens: [],
    activePlayerGuessPosition: null,
    lastGuessResult: null,
  }

  rooms.set(id, room)
  return room
}

export function getRoom(id: string): Room | undefined {
  return rooms.get(id)
}

export function deleteRoom(id: string): void {
  rooms.delete(id)
}

export function findRoomBySocketId(socketId: string): Room | undefined {
  for (const room of rooms.values()) {
    if (room.players.some((p) => p.socketId === socketId)) {
      return room
    }
  }
  return undefined
}

export function toClientView(room: Room, requestingPlayerId?: string): RoomClientView {
  const activePlayer =
    room.phase === 'playing' && room.settings.gameMode !== 'race'
      ? room.players[room.currentPlayerIndex]
      : null

  const isActivePlayer =
    requestingPlayerId !== undefined &&
    activePlayer !== null &&
    activePlayer.id === requestingPlayerId

  const view: RoomClientView = {
    ...room,
    activeCardId: room.activeCard?.id ?? null,
    activeCard: isActivePlayer ? room.activeCard ?? undefined : undefined,
  } as RoomClientView

  return view
}
