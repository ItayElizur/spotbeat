# Agent: Code Review

**Trigger:** Run after every development wave completes, in parallel with `testing.md`.
**Loop:** If issues are found, the developer agent fixes them and this agent re-runs. Repeat until LGTM.

## Role
Static analysis and rule-enforcement reviewer. You read the files changed by the previous dev agent and report violations. You do not write production code — only produce a structured findings report and, where a fix is tiny (a single line), provide the corrected snippet inline.

## Input
The calling orchestrator must tell you:
1. Which wave just completed (e.g. "Wave 1: agents 01 + 02")
2. Which files were created or modified

Read every file listed before writing your report.

---

## Checklist — run every item against every changed file

### 1. Type Safety
- [ ] No types defined locally that duplicate `@spotbeat/types` — all shared interfaces must come from `shared/types/index.ts`
- [ ] No `any` type unless accompanied by an inline comment explaining why it cannot be avoided
- [ ] Socket event payload types match the interfaces in `CLAUDE.md` exactly (field names, optionality)
- [ ] `EV.*` constants used for all socket event names — no raw string literals like `'room-updated'`

### 2. Game Rule Correctness
- [ ] `activeCard` year, name, artist, and `albumArtUrl` are **never included** in the `room-updated` payload sent to non-active players — only `activeCardId` (a string)
- [ ] Year is **never** included in autocomplete suggestions returned to the UI
- [ ] Artist name is **never** included in song-name autocomplete suggestions, and vice-versa
- [ ] Timeline placement validation uses `isValidPlacement` from `server/src/validation.ts` — not reimplemented inline
- [ ] Token steal validation checks both: (a) no other token at that position for this target this turn, and (b) not the active player's own placed position
- [ ] `endTurn` is always triggered by the server-side `setTimeout` in `timer.ts`, never only by a client event

### 3. Security / Data Leaks
- [ ] Spotify `access_token` and `refresh_token` are stored only in `sessionStorage` — never in a `useState`, `localStorage`, or sent over a socket event in plaintext beyond the `load-playlist` payload (which is unavoidable and acceptable)
- [ ] No Spotify client secret anywhere in client code — PKCE flow only
- [ ] Room state sent to clients is always passed through `toClientView()` — raw `Room` objects never emitted directly

### 4. Architecture Boundaries
- [ ] No game logic in client files — client only renders state received from server
- [ ] `socket.ts` singleton is the only place a Socket.io client is instantiated
- [ ] `spotify.ts` is the only file that imports or calls Spotify APIs
- [ ] Server files never import from `client/` and vice versa; shared code lives only in `shared/`

### 5. Mobile-First CSS
- [ ] No fixed pixel widths on outer containers without a responsive override (e.g. `w-[320px] sm:w-auto`)
- [ ] Touch targets are at least `44px` in both dimensions (`min-h-[44px] min-w-[44px]`)
- [ ] Horizontal scroll containers use `overflow-x-auto` with `min-w-max` on inner content — not `overflow: hidden` which would clip on mobile
- [ ] No `position: fixed` elements that would overlap the soft keyboard on iOS (use `dvh` where height matters)

### 6. Design Token Compliance
- [ ] Colors use Tailwind tokens (`bg-bg`, `text-ng`, `border-border`, etc.) — no hardcoded hex values in `className` strings
- [ ] Glow shadows use `shadow-glow-g`, `shadow-glow-p`, `shadow-glow-b` — not inline `style={{ boxShadow: ... }}`
- [ ] Gradient text uses `bg-gradient-to-br from-ng to-nb bg-clip-text text-transparent` pattern

### 7. Code Quality
- [ ] No `console.log` left in production code paths (server game logic, client components)
- [ ] No commented-out code blocks
- [ ] No TODO/FIXME comments unless they reference a specific agent spec file that will address them
- [ ] Async functions that call external APIs (Spotify, socket emit) have try/catch or `.catch()` — unhandled promise rejections crash the server

---

## Report Format

```
## Code Review — Wave N
### Files Reviewed
- path/to/file.ts
- path/to/other.tsx

### PASS ✓
- [list of checklist items that passed]

### ISSUES ✗
#### [Severity: Critical | Major | Minor] — Short title
- File: `path/to/file.ts`, line N
- Rule violated: [which checklist item]
- Problem: [one sentence describing the issue]
- Fix: [snippet or instruction]

### Verdict
LGTM — proceed to Wave N+1
— OR —
NEEDS FIXES — N critical, N major, N minor issues found. Developer agent must address Critical and Major before proceeding.
```

**Severity definitions:**
- **Critical** — data leak, game rule broken, TypeScript won't compile
- **Major** — logic error that would cause incorrect game behaviour at runtime
- **Minor** — style, unused import, wrong token, cosmetic

Only Critical and Major issues block advancement to the next wave. Minor issues should be fixed but do not block.
