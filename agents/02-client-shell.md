# Agent 02 — Client Shell (React + Routing + Socket Singleton + Layout)

## Dependencies
- Agent 00 must be complete: `client/` scaffold, Tailwind configured, `@spotbeat/types` resolvable

## Goal
Build the client application shell: React Router routing, a Socket.io singleton, a global game-state context, and the four page stubs with correct navigation. No game logic — just structure and navigation.

## Files to Create

```
client/src/
  App.tsx
  lib/
    socket.ts         ← Socket.io singleton
  context/
    GameContext.tsx   ← global room + player state
  pages/
    Home.tsx
    Lobby.tsx
    Game.tsx
    GameOver.tsx
  components/layout/
    PageShell.tsx     ← dark background + max-width wrapper
    Logo.tsx
```

---

## `client/src/lib/socket.ts`

Single Socket.io instance shared across the app. Do not create multiple instances.

```typescript
import { io } from 'socket.io-client'

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? 'http://localhost:3001'

export const socket = io(SERVER_URL, { autoConnect: false })
```

Connect/disconnect is managed by the context, not individual components.

---

## `client/src/context/GameContext.tsx`

```typescript
import React, { createContext, useContext, useEffect, useReducer } from 'react'
import { RoomClientView, Player, EV } from '@spotbeat/types'
import { socket } from '../lib/socket'

interface GameState {
  room: RoomClientView | null
  myPlayerId: string | null   // stored in sessionStorage so it survives HMR
}

type Action =
  | { type: 'ROOM_UPDATED'; room: RoomClientView }
  | { type: 'SET_PLAYER_ID'; id: string }
  | { type: 'RESET' }

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'ROOM_UPDATED': return { ...state, room: action.room }
    case 'SET_PLAYER_ID': return { ...state, myPlayerId: action.id }
    case 'RESET': return { room: null, myPlayerId: null }
    default: return state
  }
}

const GameContext = createContext<{ state: GameState; dispatch: React.Dispatch<Action> } | null>(null)

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    room: null,
    myPlayerId: sessionStorage.getItem('playerId'),
  })

  useEffect(() => {
    socket.connect()
    socket.on(EV.ROOM_UPDATED, ({ room }) => dispatch({ type: 'ROOM_UPDATED', room }))
    return () => { socket.off(EV.ROOM_UPDATED); socket.disconnect() }
  }, [])

  return <GameContext.Provider value={{ state, dispatch }}>{children}</GameContext.Provider>
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame must be inside GameProvider')
  return ctx
}

export function useMyPlayer(): Player | null {
  const { state } = useGame()
  return state.room?.players.find(p => p.id === state.myPlayerId) ?? null
}
```

---

## `client/src/App.tsx`

```tsx
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { GameProvider } from './context/GameContext'
import Home from './pages/Home'
import Lobby from './pages/Lobby'
import Game from './pages/Game'
import GameOver from './pages/GameOver'

export default function App() {
  return (
    <GameProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/"              element={<Home />} />
          <Route path="/room/:roomId"  element={<Lobby />} />
          <Route path="/room/:roomId/game"      element={<Game />} />
          <Route path="/room/:roomId/game-over" element={<GameOver />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </GameProvider>
  )
}
```

---

## `client/src/components/layout/PageShell.tsx`

```tsx
export default function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg text-text">
      <main className="max-w-[1160px] mx-auto px-4 sm:px-6">{children}</main>
    </div>
  )
}
```

---

## `client/src/components/layout/Logo.tsx`

```tsx
export default function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const cls = { sm: 'text-xl', md: 'text-3xl', lg: 'text-5xl' }[size]
  return (
    <span className={`font-black tracking-tight ${cls}`}>
      <span className="bg-gradient-to-br from-ng to-nb bg-clip-text text-transparent">Spot</span>
      <span>Beat</span>
    </span>
  )
}
```

---

## Page Stubs

Each page stub should:
1. Render a centered placeholder with the page name + route
2. Import and use `useGame()` so context wiring can be verified
3. Navigate to the correct next route when a button is pressed

### `client/src/pages/Home.tsx`
- Two actions: "Create Room" (emit `create-room`, on `room-updated` navigate to `/room/:id`) and "Join Room" (text input for 4-letter code, emit `join-room`, navigate to `/room/:id`)
- Show the room code input in uppercase, max 4 chars
- Display "⚠ Spotify Premium required for audio playback" below the join form

### `client/src/pages/Lobby.tsx`
- Read `roomId` from `useParams()`
- Display player list from `useGame().state.room.players`
- Host sees: playlist URL input, settings controls, Start Game button
- Non-host sees: waiting state
- On `start-game` socket event navigate to `/room/:id/game`

### `client/src/pages/Game.tsx`
- Placeholder: "Game coming in agent 04"
- On `game-over` socket event navigate to `/room/:id/game-over`

### `client/src/pages/GameOver.tsx`
- Placeholder: "Game Over"
- "Play Again" button emits `create-room` or navigates home

---

## Mobile Responsiveness Rules (apply throughout)

- Default layout is mobile-first (single column, stacked)
- Use `sm:` breakpoint (640px) to switch to two-column where needed
- Use `lg:` breakpoint (1024px) for three-column game layout
- Touch targets minimum 44×44px
- Horizontal scrolling containers: `overflow-x-auto` with `min-w-max` on inner content

---

## Definition of Done
- `npm run dev:client` starts without TypeScript errors
- Navigating to `/` shows Home with Create/Join working (room code appears in URL)
- Navigating to `/room/BEAT` shows Lobby with player list updating live
- `useGame()` returns room state in all pages
- No console errors on mobile viewport (375px)
