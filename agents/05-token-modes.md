# Agent 05 — Token System + All Game Modes

## Dependencies
- Agent 00 (types)
- Agent 01 (server game logic — `game.ts` functions exist as stubs or complete)
- Agent 02 (client shell)
- Agent 04 (game UI — `StealModal`, `TokenBadge`, `Timeline` components exist)

## Goal
Fully implement the three game modes and both token award modes on both server and client. By the end of this agent, all token flows work end-to-end.

---

## The Three Game Modes

### Mode A — Steal
Turn-based. While the active player is guessing, other players can spend a token to place it on the active player's timeline. If the token lands in the correct year gap, that player steals the card.

### Mode B — Own
Turn-based. Players spend tokens on their own timeline to get extra placement attempts (not steals). A token placed on your own timeline adds one more slot you can try for correct placement.

### Mode C — Race
No "active player". The card plays for everyone simultaneously. All players type their guess. First to submit both correct song name AND artist wins the card and adds it to their timeline.

---

## Token Award Modes

### per-field (default)
- Correct song name guess → +1 token
- Correct artist guess → +1 token
- Max 2 tokens earned per turn (one per field)

### both-correct
- Only grant a token if BOTH song name AND artist are correct in the same `submit-guess` event
- Maximum 1 token per turn

---

## Server Changes — `server/src/game.ts`

### `handleSubmitGuess` — complete implementation

```typescript
export function handleSubmitGuess(room: Room, io: Server, socket: Socket, payload: SubmitGuessPayload) {
  const player = room.players.find(p => p.socketId === socket.id)
  if (!player || !room.activeCard) return

  const nameCorrect   = matchesName(payload.songName, room.activeCard)
  const artistCorrect = matchesArtist(payload.artistName, room.activeCard)

  let tokensEarned = 0
  if (room.settings.tokenAwardMode === 'per-field') {
    if (nameCorrect)   tokensEarned++
    if (artistCorrect) tokensEarned++
  } else {
    // both-correct
    if (nameCorrect && artistCorrect) tokensEarned = 1
  }

  player.tokens += tokensEarned

  const field = nameCorrect && artistCorrect ? 'both' : nameCorrect ? 'name' : artistCorrect ? 'artist' : null
  socket.emit(EV.GUESS_RESULT, {
    correct: nameCorrect || artistCorrect,
    field,
    tokenGranted: tokensEarned > 0,
  } satisfies GuessResultPayload)

  io.to(room.id).emit(EV.ROOM_UPDATED, { room: toClientView(room) })
}
```

---

### `handlePlaceCard` — steal token resolution

After a correct placement, resolve steal tokens before awarding the card:

```typescript
function resolveStealTokens(room: Room, correctPosition: number): Player | null {
  // Find tokens placed at this exact position by other players
  const steals = room.placedTokens.filter(t =>
    t.targetPlayerId === room.players[room.currentPlayerIndex].id &&
    t.position === correctPosition
  )
  if (steals.length === 0) return null
  // If multiple tokens at same position (shouldn't happen due to validation), first one wins
  const winner = room.players.find(p => p.id === steals[0].playerId)
  return winner ?? null
}
```

In `handlePlaceCard`, after confirming placement is correct:
1. Call `resolveStealTokens(room, payload.position)`
2. If a steal winner exists → award card to that player's timeline instead of the active player
3. Emit `token-result { success: true, stolenCard: card }` to the steal winner's socket
4. Emit `placement-result { correct: true, card }` to room

---

### `handleUseToken` — validation

```typescript
export function handleUseToken(room: Room, io: Server, socket: Socket, payload: UseTokenPayload) {
  const player = room.players.find(p => p.socketId === socket.id)
  if (!player || player.tokens < 1) return

  const { targetPlayerId, position } = payload
  const activePlayer = room.players[room.currentPlayerIndex]

  if (room.settings.gameMode === 'steal') {
    // Can only target the active player in steal mode
    if (targetPlayerId !== activePlayer.id) return
  } else if (room.settings.gameMode === 'own') {
    // Can only target yourself in own mode
    if (targetPlayerId !== player.id) return
  }

  // Block position if active player already placed there this turn
  // (tracked in room as activePlayerGuessPosition — set when handlePlaceCard is called)
  const alreadyTaken = room.placedTokens.some(
    t => t.targetPlayerId === targetPlayerId && t.position === position
  )
  if (alreadyTaken) return

  player.tokens--
  room.placedTokens.push({ playerId: player.id, targetPlayerId, position })
  io.to(room.id).emit(EV.ROOM_UPDATED, { room: toClientView(room) })
}
```

---

### Own Mode — extra placement attempt

In Own mode, `room.placedTokens` represents extra guesses on your own timeline. In `handlePlaceCard`, for the Own mode:

1. If the placement is wrong AND the active player has unused own-tokens for this card:
   - Remove the used token placement from `room.placedTokens`
   - Emit `placement-result { correct: false }` to socket only (not to room — don't reveal)
   - Do NOT call `endTurn` yet — player gets another attempt
2. If all own-token positions exhausted and still wrong → discard, call `endTurn`

Track how many own-token attempts have been used this turn with a field on Room:
```typescript
// Add to Room interface in shared/types/index.ts:
ownTokenAttemptsUsed?: number
```

---

### Race Mode — `handleRaceSubmit`

```typescript
export function handleRaceSubmit(room: Room, io: Server, socket: Socket, payload: RaceSubmitPayload) {
  if (room.settings.gameMode !== 'race') return
  const player = room.players.find(p => p.socketId === socket.id)
  if (!player || !room.activeCard) return

  const nameCorrect   = matchesName(payload.songName, room.activeCard)
  const artistCorrect = matchesArtist(payload.artistName, room.activeCard)

  if (!nameCorrect || !artistCorrect) {
    socket.emit(EV.GUESS_RESULT, { correct: false, field: null, tokenGranted: false })
    return
  }

  // Winner!
  const card = room.activeCard
  room.activeCard = null
  clearTimer(room.id)

  // Insert card into winner's timeline at correct chronological position
  player.timeline.push(card)
  player.timeline.sort((a, b) => a.year - b.year)

  io.to(room.id).emit(EV.RACE_WINNER, { winnerId: player.id, winnerName: player.name, card } satisfies RaceWinnerPayload)
  io.to(room.id).emit(EV.ALBUM_ART_REVEAL, { trackId: card.id, albumArtUrl: card.albumArtUrl })

  if (checkWin(room, player)) {
    endGame(room, io, player.id)
  } else {
    startTurn(room, io)
  }
}
```

---

## Client Changes

### `TokenBadge.tsx`

```tsx
interface Props {
  count: number
  canUse: boolean     // true if it's another player's turn and mode=steal, or own turn and mode=own
  onUse: () => void
}

export default function TokenBadge({ count, canUse, onUse }: Props) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-gold font-black">🪙 {count}</span>
      {canUse && count > 0 && (
        <button onClick={onUse}
          className="text-xs font-bold bg-gradient-to-r from-gold to-amber-400 text-black
                     px-3 py-1 rounded-full hover:brightness-110 transition-all">
          Use Token
        </button>
      )}
    </div>
  )
}
```

### `RaceLeaderboard.tsx`

Live table showing all players' current guess status during Race mode.

```tsx
interface PlayerGuessStatus {
  playerId: string
  name: string
  songCorrect: boolean | null
  artistCorrect: boolean | null
  isTyping: boolean
}

interface Props { statuses: PlayerGuessStatus[] }

export default function RaceLeaderboard({ statuses }: Props) {
  return (
    <div className="bg-surface border border-border rounded-xl overflow-hidden">
      {statuses.map(s => (
        <div key={s.playerId}
          className={`flex items-center gap-3 px-3 py-2 border-b border-border last:border-0 text-sm
                      ${s.songCorrect && s.artistCorrect ? 'bg-[rgba(0,255,135,.05)] border-l-2 border-ng' : ''}`}>
          <span className="font-bold flex-1 text-text">{s.name}</span>
          <div className="flex gap-1">
            {s.isTyping
              ? <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[rgba(180,79,255,.15)] text-np border border-np/30">typing…</span>
              : <>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${s.songCorrect ? 'bg-[rgba(0,255,135,.15)] text-ng border-ng/30' : 'bg-surface text-muted border-border'}`}>
                    Song {s.songCorrect ? '✓' : '?'}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${s.artistCorrect ? 'bg-[rgba(0,255,135,.15)] text-ng border-ng/30' : 'bg-surface text-muted border-border'}`}>
                    Artist {s.artistCorrect ? '✓' : '?'}
                  </span>
                </>
            }
          </div>
        </div>
      ))}
    </div>
  )
}
```

In `Game.tsx`, maintain a `Map<playerId, PlayerGuessStatus>` state updated on each `guess-result` event.

### Mode-Conditional UI in `Game.tsx`

```
if gameMode === 'steal' and it's NOT my turn:
  → show TokenBadge with canUse=true
  → if "Use Token" pressed → open StealModal targeting active player

if gameMode === 'own' and it IS my turn:
  → show TokenBadge with canUse=true after wrong placement (if tokens remain)

if gameMode === 'race':
  → show RaceLeaderboard in right panel
  → show "🏎️ RACE MODE" banner instead of turn indicator
  → GuessPanel active for ALL players simultaneously
  → no timeline placement step
```

---

## Definition of Done
- Per-field token award: correct name gives +1, correct artist gives +1 (separately), shown in `guess-result`
- Both-correct token award: only 1 token awarded when both fields match
- Steal mode: token placed by another player at the correct year gap transfers card ownership; token at wrong gap discards card
- Own mode: token placed on own timeline allows one more placement attempt before discarding
- Race mode: first player to submit correct song + artist wins card; all other players see `race-winner` banner; RaceLeaderboard updates in real time
- `StealModal` correctly blocks: the position where the active player placed (tracked per-turn) and positions already occupied by other tokens
