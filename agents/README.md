# Agent Task Files

Each file in this directory is a self-contained spec for one development agent.
Read `CLAUDE.md` at the repo root first — it contains all shared types, game rules, socket event names, and design tokens that every agent depends on.

---

## The Dev → Review → Test Loop

After every development wave, `review.md` and `testing.md` run **in parallel** before the next wave begins. If either finds problems, the developer agent fixes them and both re-run.

```
Dev Wave N completes
        │
   ┌────┴─────────────────────┐
   │                          │
review.md                 testing.md        ← run in parallel
(static analysis)         (run test suite)
   │                          │
   └────────────┬─────────────┘
                │
        Issues / failures?
        ├── YES → dev agent fixes → loop back to review + test
        └── NO  → advance to Wave N+1
```

**review.md** checks: type safety, game-rule violations, data-leak guards, Tailwind token usage, mobile-first CSS, architecture boundaries, no `console.log`, no raw socket strings.

**testing.md** writes and runs: Vitest unit tests (server validation, rooms, game logic), @testing-library/react component tests, Socket.io integration tests (real in-process server), Playwright E2E tests (two-player flow, mobile viewport).

---

## Full Dependency Graph

```
00-shared-types   ← alone first — everything imports from this
       │
  ┌────┴────┐
  │         │
01-server  02-client-shell   ← Wave 1, run in parallel
  │         │
  │    ┌────┴──────────┐
  │    │               │
  │  03-spotify    04-game-ui   ← Wave 2, run in parallel
  │    │               │
  └────┴───────────────┘
             │
        05-token-modes   ← Wave 3
             │
        06-integration   ← Wave 4, alone

After each wave ──► review.md + testing.md (parallel loop until clean)
```

---

## Agent Index

| File | Role | Wave |
|---|---|---|
| `00-shared-types.md` | Monorepo scaffold + TypeScript interfaces | 0 |
| `01-server.md` | Express + Socket.io + game state machine | 1 |
| `02-client-shell.md` | React + Routing + GameContext + page stubs | 1 |
| `03-spotify.md` | PKCE auth + playlist fetch + search autocomplete + SDK | 2 |
| `04-game-ui.md` | Timeline, GuessPanel, StealModal, TimerRing, AlbumArt | 2 |
| `05-token-modes.md` | All token flows for steal / own / race modes | 3 |
| `06-integration.md` | Final wiring, edge cases, responsive QA | 4 |
| `review.md` | Code review — runs after every wave | Loop |
| `testing.md` | Write + run tests — runs after every wave | Loop |

---

## Rules Every Agent Must Follow

- Do not re-define types — import from `@spotbeat/types`
- Do not put game logic in the client — server is authoritative
- Do not expose `activeCard` year/name/albumArtUrl to non-active players (only `activeCardId`)
- Do not show year or artist in autocomplete dropdown items
- Do not skip the server-side timer — `endTurn` must fire even if the active player disconnects
- Do not use raw socket event strings — always use `EV.*` constants from `@spotbeat/types`
- `review.md` and `testing.md` must not modify production source files
