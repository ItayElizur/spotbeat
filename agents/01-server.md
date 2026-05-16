# Agent 01 — Server (Express + Socket.io + Game Logic)

## Dependencies
- Agent 00 must be complete: workspace scaffolded, `@spotbeat/types` resolvable, `server/src/index.ts` stub exists

## Goal
Implement the full server: room management, game state machine, turn timer, guess/placement validation, and all socket event handlers.

## Files to Create / Modify

```
server/src/
  index.ts        ← register all socket handlers (modify stub)
  rooms.ts        ← Room Map + CRUD helpers
  game.ts         ← game state machine
  timer.ts        ← server-side countdown
  validation.ts   ← placement + guess validation
  spotify.ts      ← server-side playlist fetch via Spotify Web API
```

---

## `server/src/rooms.ts`

```typescript
import { Room, Player, GameSettings, GamePhase } from '@spotbeat/types'

const rooms = new Map<string, Room>()

export function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'  // no I/O to avoid confusion
  let id: string
  do { id = Array.from({length:4}, () => chars[Math.random()*chars.length|0]).join('') }
  while (rooms.has(id))
  return id
}

export function createRoom(hostSocketId: string, hostName: string): Room {
  const hostId = crypto.randomUUID()
  const room: Room = {
    id: generateRoomId(),
    hostId,
    players: [{
      id: hostId, socketId: hostSocketId, name: hostName,
      timeline: [], tokens: 0, isHost: true,
    }],
    playlist: [], deck: [], discardPile: [],
    settings: { guessTime: 30, winCount: 10, gameMode: 'steal', tokenAwardMode: 'per-field' },
    phase: 'lobby',
    currentPlayerIndex: 0,
    activeCard: null,
    timerEndsAt: null,
    placedTokens: [],
  }
  rooms.set(room.id, room)
  return room
}

export function getRoom(id: string): Room | undefined { return rooms.get(id) }
export function deleteRoom(id: string): void { rooms.delete(id) }

export function toClientView(room: Room, requestingPlayerId?: string) {
  // Strip activeCard details — non-active players only receive activeCardId
  const { activeCard, ...rest } = room
  const isActiveTurn = room.players[room.currentPlayerIndex]?.id === requestingPlayerId
  return {
    ...rest,
    activeCardId: activeCard?.id ?? null,
    // Only expose full activeCard to the active player
    ...(isActiveTurn && activeCard ? { activeCard } : {}),
  }
}
```

---

## `server/src/validation.ts`

```typescript
import { Track } from '@spotbeat/types'

/** Returns true if inserting `card` at slot `position` maintains year order */
export function isValidPlacement(timeline: Track[], card: Track, position: number): boolean {
  const len = timeline.length
  if (position < 0 || position > len) return false
  const before = timeline[position - 1]
  const after  = timeline[position]
  if (before && card.year < before.year) return false
  if (after  && card.year > after.year)  return false
  return true
}

/** Case-insensitive, trims whitespace, ignores leading "The " */
export function normalise(s: string): string {
  return s.trim().toLowerCase().replace(/^the\s+/i, '')
}

export function matchesName(guess: string, track: Track): boolean {
  return normalise(guess) === normalise(track.name)
}

export function matchesArtist(guess: string, track: Track): boolean {
  return normalise(guess) === normalise(track.artist)
}
```

---

## `server/src/timer.ts`

```typescript
const timers = new Map<string, ReturnType<typeof setTimeout>>()

export function startTimer(roomId: string, seconds: number, onExpire: () => void): number {
  clearTimer(roomId)
  const endsAt = Date.now() + seconds * 1000
  timers.set(roomId, setTimeout(onExpire, seconds * 1000))
  return endsAt
}

export function clearTimer(roomId: string): void {
  const t = timers.get(roomId)
  if (t) { clearTimeout(t); timers.delete(roomId) }
}
```

---

## `server/src/game.ts`

Key functions — implement each fully:

### `startGame(room, io)`
1. Shuffle `room.playlist` into `room.deck`
2. Deal one starting card to each player (pop from deck, push to `player.timeline`)
3. Sort each player's timeline by year
4. Set `room.phase = 'playing'`, `room.currentPlayerIndex = 0`
5. Emit `game-started` then call `startTurn(room, io)`

### `startTurn(room, io)`
1. Clear `room.placedTokens = []`
2. Set `room.activeCard = room.deck.pop() ?? null`
3. If deck empty and no active card → call `endGame(room, io)` with most-cards winner
4. Emit `turn-started { playerId }` to room
5. Emit `room-updated` to room (client view — non-active players don't see card details)

### `handleRequestPlay(room, io, socket)`
- Only the active player may call this
- Start server timer: `room.timerEndsAt = startTimer(room.id, room.settings.guessTime, () => endTurn(room, io))`
- Emit `playback-command { action:'play', trackUri: room.activeCard.uri }` to room
- Start emitting `timer-tick` to room every second via `setInterval` (store interval, clear on endTurn)

### `handleSubmitGuess(room, io, socket, payload)`
- Identify player by socket
- Validate name + artist against `room.activeCard`
- Compute tokens earned based on `room.settings.tokenAwardMode`:
  - `per-field`: +1 for name match, +1 for artist match
  - `both-correct`: +1 only if BOTH match
- Add tokens to player
- Emit `guess-result` back to socket only
- Do NOT yet reveal the card

### `handlePlaceCard(room, io, socket, payload)`
- Only active player
- Validate position with `isValidPlacement`
- If correct:
  - Insert card into player's timeline at position, re-sort by year
  - Check token steals: for each `TokenPlacement` pointing at this player, check if placement position matches → award card to token owner instead
  - Emit `placement-result { correct: true, card }` to room
  - Emit `album-art-reveal { trackId, albumArtUrl }` to room
  - Check win condition → emit `game-over` if met, else call `startTurn`
- If wrong:
  - Push card to `discardPile`
  - Emit `placement-result { correct: false, card }` to room
  - Call `endTurn`

### `handleUseToken(room, io, socket, payload)`
- Player must have tokens > 0
- Validate slot not already taken (`room.placedTokens`) and not the active player's own guess position
- Deduct 1 token
- Add to `room.placedTokens`
- Emit `room-updated` to room

### `handleRaceSubmit(room, io, socket, payload)`
- Only valid when `room.settings.gameMode === 'race'`
- Check both name and artist match `room.activeCard`
- If correct:
  - Award card to submitting player (push to their timeline, sort by year)
  - Emit `race-winner { winnerId, winnerName, card }` to room
  - Emit `album-art-reveal` to room
  - Check win condition → `game-over` or `startTurn`
- If incorrect: emit `guess-result { correct: false }` to socket only

### `endTurn(room, io)`
- Stop timer and tick interval
- Emit `playback-command { action:'stop' }` to room
- Advance `currentPlayerIndex = (currentPlayerIndex + 1) % players.length`
- Call `startTurn`

### `endGame(room, io, winnerId)`
- Set `room.phase = 'finished'`
- Emit `game-over { winnerId, players }` to room
- Schedule room cleanup after 10 minutes

---

## `server/src/index.ts` — Socket Handler Registration

```typescript
import { EV } from '@spotbeat/types'
import { createRoom, getRoom, toClientView } from './rooms'
import * as game from './game'

io.on('connection', (socket) => {

  socket.on(EV.CREATE_ROOM, ({ playerName }) => {
    const room = createRoom(socket.id, playerName)
    socket.join(room.id)
    socket.emit(EV.ROOM_UPDATED, { room: toClientView(room) })
  })

  socket.on(EV.JOIN_ROOM, ({ roomId, playerName }) => {
    const room = getRoom(roomId)
    if (!room || room.phase !== 'lobby') { socket.emit('error', 'Room not found or game started'); return }
    const player = { id: crypto.randomUUID(), socketId: socket.id, name: playerName, timeline: [], tokens: 0, isHost: false }
    room.players.push(player)
    socket.join(roomId)
    io.to(roomId).emit(EV.ROOM_UPDATED, { room: toClientView(room) })
  })

  socket.on(EV.LOAD_PLAYLIST, async ({ playlistUrl }) => {
    // find room where socket is host, fetch tracks, store in room.playlist + room.deck
    // emit room-updated to room
  })

  socket.on(EV.UPDATE_SETTINGS, ({ settings }) => {
    // host only — merge settings, emit room-updated
  })

  socket.on(EV.START_GAME, () => {
    const room = findRoomBySocket(socket.id)
    if (!room || !isHost(room, socket.id)) return
    game.startGame(room, io)
  })

  socket.on(EV.REQUEST_PLAY,   () => { const r = findRoomBySocket(socket.id); if (r) game.handleRequestPlay(r, io, socket) })
  socket.on(EV.SUBMIT_GUESS,   (p) => { const r = findRoomBySocket(socket.id); if (r) game.handleSubmitGuess(r, io, socket, p) })
  socket.on(EV.PLACE_CARD,     (p) => { const r = findRoomBySocket(socket.id); if (r) game.handlePlaceCard(r, io, socket, p) })
  socket.on(EV.USE_TOKEN,      (p) => { const r = findRoomBySocket(socket.id); if (r) game.handleUseToken(r, io, socket, p) })
  socket.on(EV.RACE_SUBMIT,    (p) => { const r = findRoomBySocket(socket.id); if (r) game.handleRaceSubmit(r, io, socket, p) })

  socket.on('disconnect', () => {
    // find room, remove player, reassign host if needed, emit room-updated
    // if room is empty, delete it
  })
})
```

---

## `server/src/spotify.ts`

```typescript
import axios from 'axios'
import { Track } from '@spotbeat/types'

/** Extract playlist ID from any Spotify playlist URL */
function extractPlaylistId(url: string): string {
  const match = url.match(/playlist\/([A-Za-z0-9]+)/)
  if (!match) throw new Error('Invalid playlist URL')
  return match[1]
}

/** Fetch all tracks (handles Spotify's 100-item pagination) */
export async function fetchPlaylistTracks(playlistUrl: string, accessToken: string): Promise<Track[]> {
  const id = extractPlaylistId(playlistUrl)
  const tracks: Track[] = []
  let url: string | null = `https://api.spotify.com/v1/playlists/${id}/tracks?limit=100&fields=next,items(track(id,name,artists,album(images,release_date),uri))`

  while (url) {
    const res = await axios.get(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    for (const item of res.data.items) {
      const t = item.track
      if (!t || !t.id) continue
      tracks.push({
        id: t.id,
        name: t.name,
        artist: t.artists[0]?.name ?? 'Unknown',
        albumArtUrl: t.album.images[0]?.url ?? '',
        year: parseInt(t.album.release_date?.slice(0, 4) ?? '0', 10),
        uri: t.uri,
      })
    }
    url = res.data.next
  }
  return tracks
}
```

---

## Definition of Done
- `npm run dev:server` starts without TypeScript errors
- `create-room` → `join-room` from two sockets works; both receive `room-updated`
- `load-playlist` with a real Spotify URL stores tracks in the room
- Full turn cycle works: `start-game` → `request-play` → `submit-guess` → `place-card` → next `turn-started`
- Server fires `endTurn` via timeout even if the active player's socket disconnects
- Win condition emits `game-over` correctly
