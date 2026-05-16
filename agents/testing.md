# Agent: Testing

**Trigger:** Run after every development wave completes, in parallel with `review.md`.
**Loop:** If tests fail, the developer agent fixes the code and this agent re-runs. Repeat until all tests pass.

## Role
Write and run tests for the wave just completed. You own the test files — you create them, run them, and report results. You do not modify production code; only test files.

## Testing Stack

| Scope | Tool | Config file |
|---|---|---|
| Server unit + integration | Vitest | `server/vitest.config.ts` |
| Client component | Vitest + @testing-library/react | `client/vitest.config.ts` |
| E2E (full game flows) | Playwright | `playwright.config.ts` (root) |

Install once (agent 00 does not do this — first time this agent runs, install if missing):
```bash
# server
npm install -D vitest @vitest/coverage-v8 --workspace=server

# client
npm install -D vitest @testing-library/react @testing-library/user-event jsdom --workspace=client

# E2E (root)
npm install -D @playwright/test
npx playwright install --with-deps chromium
```

---

## Test Files Per Wave

### Wave 0 — Shared Types + Scaffold
**File:** `shared/types/index.test.ts`
```
- EV object has no duplicate values (all event names are unique strings)
- RoomClientView type does not include the full activeCard fields (type-level test via tsd or assignability check)
```

### Wave 1 — Server + Client Shell

**File:** `server/src/validation.test.ts`
```typescript
import { describe, it, expect } from 'vitest'
import { isValidPlacement, matchesName, matchesArtist, normalise } from './validation'
import type { Track } from '@spotbeat/types'

const t = (year: number): Track => ({ id:'', name:'', artist:'', albumArtUrl:'', year, uri:'' })

describe('isValidPlacement', () => {
  it('empty timeline: any position 0 is valid', () => expect(isValidPlacement([], t(1990), 0)).toBe(true))
  it('empty timeline: position 1 is invalid', () => expect(isValidPlacement([], t(1990), 1)).toBe(false))
  it('before first card: year must be <=', () => {
    expect(isValidPlacement([t(2000)], t(1990), 0)).toBe(true)
    expect(isValidPlacement([t(2000)], t(2010), 0)).toBe(false)
  })
  it('after last card: year must be >=', () => {
    expect(isValidPlacement([t(2000)], t(2010), 1)).toBe(true)
    expect(isValidPlacement([t(2000)], t(1990), 1)).toBe(false)
  })
  it('between two cards: year must be in range', () => {
    expect(isValidPlacement([t(1980), t(2000)], t(1990), 1)).toBe(true)
    expect(isValidPlacement([t(1980), t(2000)], t(2010), 1)).toBe(false)
    expect(isValidPlacement([t(1980), t(2000)], t(1970), 1)).toBe(false)
  })
  it('equal year is always valid adjacent to same year', () => {
    expect(isValidPlacement([t(2000), t(2000)], t(2000), 1)).toBe(true)
  })
  it('negative position is invalid', () => expect(isValidPlacement([t(2000)], t(1990), -1)).toBe(false))
})

describe('normalise + matchesName + matchesArtist', () => {
  const track = { ...t(2000), name: 'The Shape of You', artist: 'Ed Sheeran' }
  it('case insensitive match', () => expect(matchesName('the shape of you', track)).toBe(true))
  it('trims whitespace', () => expect(matchesName('  The Shape of You  ', track)).toBe(true))
  it('strips leading "The "', () => expect(matchesName('shape of you', track)).toBe(true))
  it('wrong name fails', () => expect(matchesName('shape of us', track)).toBe(false))
  it('artist match', () => expect(matchesArtist('ed sheeran', track)).toBe(true))
  it('artist wrong', () => expect(matchesArtist('ed sheerer', track)).toBe(false))
})
```

**File:** `server/src/rooms.test.ts`
```
- generateRoomId returns a 4-character uppercase string
- generateRoomId never returns a duplicate for 100 calls on an empty map
- createRoom returns a Room with phase='lobby', 1 player (host), empty deck
- getRoom returns undefined for unknown id
```

**File:** `client/src/lib/socket.test.ts`
```
- socket is a singleton — two imports return the same object reference
- socket.connected is false initially (autoConnect: false)
```

---

### Wave 2 — Spotify + Game UI Components

**File:** `client/src/components/game/TimerRing.test.tsx`
```
- renders secondsLeft text
- applies green color when secondsLeft > 10
- applies gold color when secondsLeft <= 10 and > 5
- applies red/danger color when secondsLeft <= 5
- stroke-dashoffset decreases as secondsLeft decreases (snapshot or attribute check)
```

**File:** `client/src/components/game/AlbumArt.test.tsx`
```
- renders placeholder (🎵 emoji or dark div) when revealed=false
- renders img tag when revealed=true and src is provided
- img has correct src attribute
- does not render img when revealed=false even if src is set
```

**File:** `client/src/components/game/Timeline.test.tsx`
```
- renders N CardSlots for N cards
- renders N+1 drop zones when onPlace is provided (one between each card plus two edges)
- renders 0 drop zones when onPlace is undefined (read-only mode)
- clicking a drop zone calls onPlace with the correct position index
- blocked positions render with cursor-not-allowed and do not call onPlace on click
- steal mode renders gold-colored drop zones
```

**File:** `client/src/components/game/GuessPanel.test.tsx`
```
- renders song name input and artist input
- typing in song name input calls searchSongNames (mock the spotify module)
- selecting an autocomplete item fills the input and closes the dropdown
- clicking Submit emits EV.SUBMIT_GUESS with current input values (mock socket)
- autocomplete items show only name text — no year, no artist info visible in song field
- autocomplete items show only artist name — no song info in artist field
```

**File:** `server/src/game.test.ts`
```
- startGame shuffles the deck and deals one starting card to each player
- startTurn sets activeCard to the top of the deck
- handleSubmitGuess per-field: correct name gives +1 token, correct artist gives +1 token
- handleSubmitGuess both-correct: gives 1 token only when both match, 0 when only one matches
- handlePlaceCard correct position: card moved to player timeline, album-art-reveal emitted
- handlePlaceCard wrong position: card goes to discardPile, endTurn called
- handleRaceSubmit correct: card awarded to submitter, race-winner emitted
- handleRaceSubmit incorrect: guess-result { correct: false } emitted to socket only
```

---

### Wave 3 — Token Modes

**File:** `server/src/game.token.test.ts`
```
- handleUseToken in steal mode: validates only active player can be targeted
- handleUseToken in own mode: validates only self can be targeted
- handleUseToken: deducts 1 token from player
- handleUseToken: rejects if position already occupied in placedTokens
- handleUseToken: rejects if player has 0 tokens
- resolveStealTokens: returns token owner when token is at correct position
- resolveStealTokens: returns null when no token matches the correct position
- Steal token: card goes to token owner's timeline when steal succeeds
- Steal token: card discarded when steal at wrong position
- Own mode: player gets another placement attempt after failed placement with token
- Own mode: card discarded after all own-token attempts exhausted
```

---

### Wave 4 — Integration + E2E

**File:** `server/src/integration.test.ts` (uses Socket.io test client)
```typescript
// Use socket.io-client to connect two test clients to the real server
import { createServer } from 'http'
import { Server } from 'socket.io'
import { io as Client } from 'socket.io-client'

// Tests:
// - host creates room, client joins, both receive room-updated
// - start-game deals starting cards to all players
// - full turn cycle: request-play → submit-guess → place-card → turn-started (next player)
// - timer expiry fires endTurn server-side (set guessTime=1 for test speed)
// - disconnect mid-turn: endTurn still fires after timer
// - win condition: room emits game-over when winCount reached
```

**File:** `tests/e2e/game-flow.spec.ts` (Playwright)
```typescript
import { test, expect } from '@playwright/test'

test('two players complete a full lobby-to-game flow', async ({ browser }) => {
  const hostCtx   = await browser.newContext()
  const playerCtx = await browser.newContext()
  const host   = await hostCtx.newPage()
  const player = await playerCtx.newPage()

  await host.goto('/')
  // Host creates room
  await host.getByText('Create Room').click()
  const roomCode = await host.locator('[data-testid="room-code"]').textContent()

  // Player joins
  await player.goto('/')
  await player.locator('[data-testid="room-input"]').fill(roomCode!)
  await player.getByText('Join').click()

  // Both see each other in lobby
  await expect(host.locator('[data-testid="player-list"]')).toContainText('Player')
  await expect(player.locator('[data-testid="player-list"]')).toContainText('Host')
})

test('autocomplete does not reveal year or artist in song name field', async ({ page }) => {
  // ... navigate to game, type in song name input, assert suggestions contain no years
})

test('timeline placement fires placement-result', async ({ browser }) => {
  // ... full turn: play → guess → click drop zone → verify result toast
})

test('mobile viewport: no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  expect(overflow).toBe(false)
})
```

---

## Running Tests

```bash
# Unit + integration (server)
npm run test --workspace=server               # watch mode
npm run test --workspace=server -- --run      # CI mode (single pass)

# Unit + component (client)
npm run test --workspace=client -- --run

# E2E (requires both dev servers running)
npx playwright test

# Coverage report
npm run test --workspace=server -- --coverage
```

Add to root `package.json` scripts:
```json
"test": "npm run test --workspaces -- --run",
"test:e2e": "playwright test",
"test:coverage": "npm run test --workspaces -- --coverage --run"
```

---

## Report Format

```
## Test Report — Wave N
### Environment
- Node: vX.X.X
- Vitest: vX.X.X
- Playwright: vX.X.X

### Unit / Integration Results
PASS  server/src/validation.test.ts          (12 tests, 0 failed)
PASS  server/src/rooms.test.ts               (4 tests, 0 failed)
FAIL  server/src/game.test.ts                (8 tests, 2 failed)
  ✗ handleSubmitGuess per-field: correct name gives +1 token
    Expected: tokens = 1, Received: tokens = 0
    at game.ts:47
  ✗ handlePlaceCard correct position: card moved to player timeline
    TypeError: Cannot read property 'push' of undefined
    at game.ts:91

### E2E Results
PASS  tests/e2e/game-flow.spec.ts:lobby flow (2.3s)
SKIP  tests/e2e/game-flow.spec.ts:full turn  (skipped — server test failures block)

### Verdict
NEEDS FIXES — 2 unit test failures. Developer agent must fix before proceeding.
— OR —
ALL PASS — Wave N complete. Proceed to Wave N+1.
```

---

## What This Agent Must NOT Do
- Do not modify production source files (`server/src/*.ts`, `client/src/**/*.tsx` etc.)
- Do not mock the Socket.io server in integration tests — use a real in-process server
- Do not write tests that depend on Spotify Premium or live Spotify API — mock `spotify.ts` at the module boundary
- Do not skip a test because it is hard to write — flag it in the report as "needs implementation" with a reason
