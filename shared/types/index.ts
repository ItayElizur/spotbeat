// ── Core game types ─────────────────────────────────────────────

export type GameMode = 'steal' | 'own' | 'race'
export type TokenAwardMode = 'per-field' | 'both-correct'
export type GamePhase = 'lobby' | 'playing' | 'finished'

export interface GameSettings {
  guessTime: number          // seconds, default 30, range 10–90
  clipDuration: number       // seconds of song clip per turn, default 30
  winCount: number           // cards to win, default 10, range 5–20
  gameMode: GameMode
  tokenAwardMode: TokenAwardMode
  stealTime: number          // seconds for steal window after lock-in, default 15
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
  isSpectator?: boolean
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
  placedTokens: TokenPlacement[]  // tokens placed this turn
  activePlayerGuessPosition: number | null  // position where active player placed (blocks steal tokens)
  lastGuessResult: { nameCorrect: boolean; artistCorrect: boolean } | null
}

// RoomClientView strips activeCard details — only exposes id to non-active players
export type RoomClientView = Omit<Room, 'activeCard'> & {
  activeCardId: string | null   // clients never see year/name/art until revealed
}

// ── Socket payloads — Client → Server ───────────────────────────

export interface JoinRoomPayload       { roomId: string; playerName: string }
export interface LoadPlaylistPayload   { playlistUrl: string; accessToken?: string; tracks?: Track[] }
export interface UpdateSettingsPayload { settings: Partial<GameSettings> }
export interface SubmitGuessPayload    { songName: string; artistName: string }
export interface PlaceCardPayload      { position: number; positions?: number[] }
export interface UseTokenPayload       { targetPlayerId: string; position: number }
export interface RaceSubmitPayload     { songName: string; artistName: string }

// ── Socket payloads — Server → Client ───────────────────────────

export interface RoomUpdatedPayload     { room: RoomClientView }
export interface TurnStartedPayload     { playerId: string | null } // null in race mode
export interface PlaybackCommandPayload { action: 'play' | 'stop'; trackUri: string }
export interface TimerTickPayload       { secondsLeft: number }
export interface GuessResultPayload     { correct: boolean; field: 'name' | 'artist' | 'both' | null; tokenGranted: boolean }
export interface AlbumArtRevealPayload  { trackId: string; albumArtUrl: string }
export interface PlacementResultPayload { correct: boolean; card: Track; canRetry?: boolean }
export interface TokenResultPayload     { success: boolean; stolenCard?: Track; reason?: 'duplicate' }
export interface RaceWinnerPayload      { winnerId: string; winnerName: string; card: Track }
export interface GameOverPayload        { winnerId: string; players: Player[] }
export interface SkipVoteUpdatedPayload { votes: number; total: number }
export interface TransitionStartPayload {
  card: Track
  placementCorrect: boolean
  nameCorrect: boolean | null
  artistCorrect: boolean | null
  cardOwnerId: string | null   // null = discarded
  activePlayerId: string
  nextPlayerId: string | null
  nextPlayerName: string
  transitionSeconds: number
  discardReason?: 'timeout' | 'wrong' | 'gave-up'
}
export interface StealWindowStartPayload {
  secondsLeft: number
  lockedPosition: number
}
export interface KickPlayerPayload { playerId: string }

// ── Socket event name constants ──────────────────────────────────

export const EV = {
  // client → server
  CREATE_ROOM:       'create-room',
  JOIN_ROOM:         'join-room',
  LOAD_PLAYLIST:     'load-playlist',
  UPDATE_SETTINGS:   'update-settings',
  START_GAME:        'start-game',
  REQUEST_PLAY:      'request-play',
  SUBMIT_GUESS:      'submit-guess',
  PLACE_CARD:        'place-card',
  USE_TOKEN:         'use-token',
  RACE_SUBMIT:       'race-submit',
  REQUEST_FULL_SONG: 'request-full-song',
  SKIP_TRANSITION:   'skip-transition',
  KICK_PLAYER:       'kick-player',
  LEAVE_ROOM:        'leave-room',
  PASS_STEAL:        'pass-steal',
  RACE_GIVE_UP:      'race-give-up',

  // server → client
  ROOM_UPDATED:         'room-updated',
  GAME_STARTED:         'game-started',
  TURN_STARTED:         'turn-started',
  PLAYBACK_COMMAND:     'playback-command',
  TIMER_TICK:           'timer-tick',
  GUESS_RESULT:         'guess-result',
  ALBUM_ART_REVEAL:     'album-art-reveal',
  PLACEMENT_RESULT:     'placement-result',
  TOKEN_RESULT:         'token-result',
  RACE_WINNER:          'race-winner',
  GAME_OVER:            'game-over',
  TRANSITION_START:     'transition-start',
  FULL_SONG_PLAYING:    'full-song-playing',
  KICKED:               'kicked',
  STEAL_WINDOW_START:   'steal-window-start',
  SPECTATOR_JOINED:     'spectator-joined',
  SKIP_VOTE_UPDATED:    'skip-vote-updated',
} as const

export type EVKey = typeof EV[keyof typeof EV]
