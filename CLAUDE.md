# BeatSpot — Project Context

BeatSpot is a multiplayer Spotify-powered timeline guessing game. Players listen to hidden tracks and place them in chronological order on a personal timeline. First to collect Y cards wins.

## Quick Reference
- Visual design reference: `plan.html` (open in browser — all screens mocked up)
- Agent task files: `agents/` directory — read `agents/README.md` first

---

## Tech Stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + TypeScript + Vite |
| Styling | Tailwind CSS (dark DJ theme — see Design Tokens below) |
| Backend | Node.js + Express + Socket.io |
| Language | TypeScript throughout (client, server, shared) |
| Dev server | `ts-node-dev` (server), Vite HMR (client) |
| Spotify playback | Web Playback SDK (requires Premium) |
| Spotify data | Web API (PKCE auth, no server secret) |
| Autocomplete | Spotify Search API — `GET /v1/search` live queries |
| State | In-memory `Map<string, Room>` on server — no database |

---

## Directory Structure

```
spotbeat/
  package.json          ← workspace root (npm workspaces)
  CLAUDE.md             ← this file
  plan.html             ← visual design reference
  agents/               ← parallel agent specs
  shared/
    types/
      index.ts          ← ALL TypeScript interfaces — source of truth
      package.json
  client/
    package.json
    vite.config.ts
    tailwind.config.ts
    index.html
    src/
      main.tsx
      App.tsx           ← React Router root
      lib/
        spotify.ts      ← Spotify auth + API + SDK wrapper
        socket.ts       ← Socket.io client singleton
      pages/
        Home.tsx
        Lobby.tsx
        Game.tsx
        GameOver.tsx
      components/
        Timeline.tsx
        CardSlot.tsx
        GuessPanel.tsx
        StealModal.tsx
        AlbumArt.tsx
        TimerRing.tsx
        PlayerSidebar.tsx
        TokenBadge.tsx
  server/
    package.json
    tsconfig.json
    src/
      index.ts          ← Express + Socket.io bootstrap
      rooms.ts          ← Room Map, createRoom, joinRoom, getRoomState
      game.ts           ← startGame, startTurn, submitGuess, placeCard, endTurn
      timer.ts          ← server-side countdown, fires endTurn on expiry
      spotify.ts        ← server-side Spotify Web API calls (playlist fetch)
      validation.ts     ← placement year-order check, guess string match
```

---

## Shared Types — canonical interfaces (do not duplicate)

All types live in `shared/types/index.ts`. Import from `@spotbeat/types` in both client and server.

```typescript
export type GameMode = 'steal' | 'own' | 'race'
export type TokenAwardMode = 'per-field' | 'both-correct'
export type GamePhase = 'lobby' | 'playing' | 'finished'

export interface GameSettings {
  guessTime: number          // seconds, default 30, range 10–90
  winCount: number           // cards to win, default 10, range 5–20
  gameMode: GameMode
  tokenAwardMode: TokenAwardMode
}

export interface Track {
  id: string
  name: string               // display name — used for guess validation
  artist: string             // primary artist name — used for guess validation
  albumArtUrl: string        // Spotify CDN URL — NOT sent to guessing player until revealed
  year: number               // extracted from album.release_date
  uri: string                // spotify:track:... — used by Playback SDK
}

export interface TokenPlacement {
  playerId: string           // who placed the token
  position: number           // slot index on targetPlayer's timeline
  targetPlayerId: string
}

export interface Player {
  id: string                 // stable UUID assigned on join
  socketId: string           // current socket (changes on reconnect)
  name: string
  timeline: Track[]          // sorted ascending by year
  tokens: number
  isHost: boolean
}

export interface Room {
  id: string                 // 4-letter uppercase code e.g. "BEAT"
  hostId: string
  players: Player[]
  playlist: Track[]          // all tracks from Spotify
  deck: Track[]              // shuffled, undealt
  discardPile: Track[]
  settings: GameSettings
  phase: GamePhase
  currentPlayerIndex: number
  activeCard: Track | null   // server knows; clients receive only id until revealed
  timerEndsAt: number | null // Unix ms — clients use this to render countdown
  placedTokens: TokenPlacement[]  // tokens placed this turn by other players
}

// ── Socket payloads — Client → Server ──────────────────────────
export interface JoinRoomPayload      { roomId: string; playerName: string }
export interface LoadPlaylistPayload  { playlistUrl: string }
export interface UpdateSettingsPayload{ settings: Partial<GameSettings> }
export interface SubmitGuessPayload   { songName: string; artistName: string }
export interface PlaceCardPayload     { position: number }
export interface UseTokenPayload      { targetPlayerId: string; position: number }
export interface RaceSubmitPayload    { songName: string; artistName: string }

// ── Socket payloads — Server → Client ──────────────────────────
export interface RoomUpdatedPayload     { room: RoomClientView }
export interface TurnStartedPayload     { playerId: string }
export interface PlaybackCommandPayload { action: 'play' | 'stop'; trackUri: string }
export interface TimerTickPayload       { secondsLeft: number }
export interface GuessResultPayload     { correct: boolean; field: 'name' | 'artist' | 'both'; tokenGranted: boolean }
export interface AlbumArtRevealPayload  { trackId: string; albumArtUrl: string }
export interface PlacementResultPayload { correct: boolean; card: Track }
export interface TokenResultPayload     { success: boolean; stolenCard?: Track }
export interface RaceWinnerPayload      { winnerId: string; winnerName: string; card: Track }
export interface GameOverPayload        { winnerId: string; players: Player[] }

// RoomClientView strips activeCard details — only exposes id to non-active players
export type RoomClientView = Omit<Room, 'activeCard'> & {
  activeCardId: string | null   // clients never see year/name until revealed
}
```

---

## Socket Event Names (string constants)

```typescript
// client → server
export const EV = {
  CREATE_ROOM:      'create-room',
  JOIN_ROOM:        'join-room',
  LOAD_PLAYLIST:    'load-playlist',
  UPDATE_SETTINGS:  'update-settings',
  START_GAME:       'start-game',
  REQUEST_PLAY:     'request-play',
  SUBMIT_GUESS:     'submit-guess',
  PLACE_CARD:       'place-card',
  USE_TOKEN:        'use-token',
  RACE_SUBMIT:      'race-submit',

  // server → client
  ROOM_UPDATED:     'room-updated',
  GAME_STARTED:     'game-started',
  TURN_STARTED:     'turn-started',
  PLAYBACK_COMMAND: 'playback-command',
  TIMER_TICK:       'timer-tick',
  GUESS_RESULT:     'guess-result',
  ALBUM_ART_REVEAL: 'album-art-reveal',
  PLACEMENT_RESULT: 'placement-result',
  TOKEN_RESULT:     'token-result',
  RACE_WINNER:      'race-winner',
  GAME_OVER:        'game-over',
} as const
```

---

## Game Rules (authoritative)

### Turn flow (Steal / Own modes)
1. Server emits `turn-started` to all clients
2. Active player presses Play → server starts X-second timer, emits `playback-command {play}`
3. Active player optionally types song name and/or artist (autocomplete from Spotify Search API)
4. Active player submits guess → server validates, emits `guess-result`
   - **per-field** token mode: correct name → +1 token, correct artist → +1 token (up to 2)
   - **both-correct** mode: both name AND artist correct → +1 token only
5. While active player's timer runs, other players may use a token:
   - **Steal mode**: place token on active player's timeline at any slot not already taken and not where the active player themselves placed
   - **Own mode**: place token on their own timeline for an extra placement attempt
6. Active player drags/taps a slot on their own timeline to place the hidden card
7. Server checks year-order: card's year must fall between adjacent timeline cards (or at edges)
   - Correct → player keeps card, card revealed to all, `album-art-reveal` emitted
   - Wrong → card discarded
8. Steal token resolution: if any token landed in the correct year gap, that player steals the card instead
9. Server calls `endTurn`, advances `currentPlayerIndex`, emits next `turn-started`

### Turn flow (Race mode)
1. Server emits `turn-started` — this turn belongs to no single player
2. Card plays for everyone simultaneously
3. Any player may submit `race-submit {songName, artistName}`
4. First player with both fields correct → wins the card, it's added to their timeline
5. Server emits `race-winner`, then `album-art-reveal`, then next `turn-started`
6. If nobody guesses before timer expires → card discarded

### Timeline placement validation
A position `p` (0-based slot index) is **correct** when:
- `p === 0` and `card.year <= timeline[0].year`  
- `p === timeline.length` and `card.year >= timeline[timeline.length-1].year`
- `0 < p < timeline.length` and `timeline[p-1].year <= card.year <= timeline[p].year`

Cards with equal years are always valid at any slot adjacent to that year.

### Token steal validation (Steal mode)
A token placement at `position` on `targetPlayer`'s timeline is **invalid** if:
- `position` is where the active player placed their own guess (if they already placed)
- Another `TokenPlacement` already occupies that `position` for `targetPlayerId` this turn

### Win condition
After every `placeCard` and `race-winner` event, check if any player's `timeline.length >= settings.winCount`. If yes, emit `game-over` immediately.

Deck exhausted before winner: player with most timeline cards wins (tiebreak: earliest in turn order).

---

## Design Tokens (Tailwind / CSS)

```
bg:        #08080f   card: #111120   surface: #1a1a2e   border: #2a2a45
text:      #f0f0ff   muted: #8888aa
neon-green:#00ff87   neon-purple:#b44fff   neon-blue:#00d4ff   neon-pink:#ff2d9b
gold:      #ffd700   danger:#ff4466
grad:      linear-gradient(135deg,#00ff87,#00d4ff)
grad2:     linear-gradient(135deg,#b44fff,#ff2d9b)
```

All active/selected states use neon-green glow: `box-shadow: 0 0 18px rgba(0,255,135,.35)`

---

## Key Constraints

- **Spotify Premium required** for Web Playback SDK — surface this on the Home screen
- **Never expose `activeCard` details** to non-active players in socket payloads — only send `activeCardId`
- **Never show year or artist** in autocomplete suggestions — only the bare name text
- **All game logic runs server-side** — client only renders state, never decides outcomes
- **Timer is server-authoritative** — `timerEndsAt` (Unix ms) is sent to clients; client renders countdown from it. Server fires `endTurn` independently via `setTimeout`
- **Autocomplete** calls `GET /v1/search` on the full Spotify catalog (not just the playlist). Debounce 300 ms. Strip everything except `name`/`artists[0].name` before sending to UI

---

## Dev Commands (once scaffold exists)

```bash
npm run dev          # starts both client (5173) and server (3001) concurrently
npm run dev:client   # Vite only
npm run dev:server   # ts-node-dev only
npm run build        # production build
npm run typecheck    # tsc --noEmit across all workspaces
```
