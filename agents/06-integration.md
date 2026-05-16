# Agent 06 — Integration, Polish & Edge Cases

## Dependencies
All previous agents complete (00–05).

## Goal
Wire everything together, fix edge cases, and do a full responsive QA pass.

---

## Checklist

### Routing & Auth
- [ ] `/auth/callback` route handles Spotify code exchange and redirects back
- [ ] If user is not Spotify-authed, redirect to login before entering a room
- [ ] Room code in URL always uppercase; joining with lowercase code works (normalise on server)

### Lobby
- [ ] Playlist URL accepted in all Spotify URL forms (open.spotify.com, spotify: URI, share link)
- [ ] Non-host players see a "Waiting for host to start" state, not a broken form
- [ ] Host leaving lobby promotes next player to host

### Game Loop
- [ ] Timer ring counts down in sync with `timer-tick` events
- [ ] If `timer-tick` stops (disconnect), client falls back to local countdown from `timerEndsAt`
- [ ] `endTurn` fires server-side via `setTimeout` even if active player's socket disconnects mid-turn
- [ ] `playback-command { stop }` fires at turn end — no audio bleeds into next turn

### Token Flows
- [ ] Token count in sidebar/badge stays in sync after every `room-updated`
- [ ] `StealModal` closes automatically when `placement-result` is emitted (turn resolved)
- [ ] "Cancel — keep token" restores the token (server must handle a `cancel-token` event, or never deduct until confirmed)
- [ ] Own mode: after a wrong placement attempt using a token, the timeline re-enables drop zones

### Race Mode
- [ ] `RaceLeaderboard` resets between turns
- [ ] If nobody guesses within timer: card discarded, `turn-started` fires for next turn
- [ ] Winner banner shown to all players before next turn starts (2 second delay)

### Album Art
- [ ] `album-art-reveal` fires for starting cards too (after `game-started`)
- [ ] Album art URL is HTTPS — some older Spotify images are HTTP; upgrade if needed
- [ ] Broken image URLs fall back to the placeholder without throwing

### Disconnect Handling
- [ ] Player disconnects during their turn → `endTurn` fires, their turn is skipped
- [ ] Host disconnects in lobby → next player in list becomes host, `room-updated` emitted
- [ ] Host disconnects in game → same promotion; game continues
- [ ] All players disconnect → room cleaned up after 30 seconds

### Win / Deck Exhaustion
- [ ] Win condition checked after every `placeCard` and `race-winner` (not just at turn end)
- [ ] Deck exhausts mid-game: player with most cards in timeline wins
- [ ] Tiebreak on deck exhaustion: player earliest in `players` array wins

### Mobile QA (test at 375px width)
- [ ] Home: both buttons full-width, room code input large and centred
- [ ] Lobby: player grid wraps, settings stack vertically
- [ ] Game: timeline scrolls horizontally without page-level overflow
- [ ] GuessPanel: autocomplete dropdown does not overflow viewport
- [ ] StealModal: full-screen overlay, timeline scroll works with touch
- [ ] No fixed elements overlap input fields when soft keyboard is open (use `dvh` units)

### Spotify Edge Cases
- [ ] Token refresh works silently after 60 minutes
- [ ] Playback fails gracefully if non-Premium account — show toast "Spotify Premium required"
- [ ] Playlist with < 2 tracks per player is blocked with an error message in lobby
- [ ] Private playlist that the host doesn't own shows a friendly error (Spotify API 403)

---

## Performance
- [ ] `searchSongNames` / `searchArtists` abort previous fetch if a new keystroke arrives before 300ms (use `AbortController`)
- [ ] `room-updated` payload is not sent at high frequency — only emit on state change, not on every tick
- [ ] Timeline with 10+ cards still renders without jank on mobile (use `will-change: transform` on the scroll container)

---

## Final Smoke Test

1. Open two browser tabs as Player A and Player B
2. Player A creates a room, Player B joins
3. Player A pastes a Spotify playlist URL → tracks load in both tabs
4. Player A starts the game → both players receive starting cards with album art
5. Player A's turn: press Play → audio plays → type a song name (autocomplete appears, no year shown) → submit → token awarded if correct
6. Player A places card on timeline → `placement-result` received → album art reveals
7. Player B uses a token (steal mode): StealModal opens → places token → `token-result` received
8. Play continues until one player reaches `winCount` → `game-over` screen shows
9. Repeat on mobile viewport: same flow works with touch

---

## Deployment Notes (future)
- Server needs persistent process manager (PM2 or similar) — rooms live in memory
- In-memory rooms are lost on server restart — acceptable for MVP
- For production: replace `Map<string,Room>` with Redis for multi-instance support
- Spotify app credentials must be registered at developer.spotify.com with the production redirect URI
