# Agent 00 — Monorepo Scaffold + Shared Types

**Run this agent alone before all others. Everything else imports from the output.**

## Goal
Bootstrap the npm workspace and write the canonical TypeScript type definitions that all other agents import from.

## Dependencies
None — this is the first agent.

## Output
- `package.json` (workspace root)
- `shared/types/package.json` + `shared/types/index.ts`
- `client/package.json` + `client/vite.config.ts` + `client/tailwind.config.ts` + `client/src/main.tsx` (minimal stubs)
- `server/package.json` + `server/tsconfig.json` + `server/src/index.ts` (minimal stub)
- `.gitignore` update

---

## 1. Workspace Root `package.json`

```json
{
  "name": "spotbeat",
  "private": true,
  "workspaces": ["shared/types", "client", "server"],
  "scripts": {
    "dev": "concurrently \"npm run dev:server\" \"npm run dev:client\"",
    "dev:client": "npm run dev --workspace=client",
    "dev:server": "npm run dev --workspace=server",
    "build": "npm run build --workspace=client && npm run build --workspace=server",
    "typecheck": "tsc --noEmit -p shared/types/tsconfig.json && tsc --noEmit -p client/tsconfig.json && tsc --noEmit -p server/tsconfig.json"
  },
  "devDependencies": {
    "concurrently": "^8.0.0"
  }
}
```

## 2. `shared/types/package.json`

```json
{
  "name": "@spotbeat/types",
  "version": "1.0.0",
  "main": "index.ts",
  "types": "index.ts"
}
```

## 3. `shared/types/index.ts`

Copy the full type block verbatim from `CLAUDE.md` — the interfaces for `GameMode`, `TokenAwardMode`, `GamePhase`, `GameSettings`, `Track`, `TokenPlacement`, `Player`, `Room`, `RoomClientView`, all socket payload interfaces, and the `EV` constants object.

Do not add, remove, or rename any field — this is the contract between all agents.

## 4. `client/package.json`

```json
{
  "name": "@spotbeat/client",
  "private": true,
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build"
  },
  "dependencies": {
    "@spotbeat/types": "*",
    "react": "^18.0.0",
    "react-dom": "^18.0.0",
    "react-router-dom": "^6.0.0",
    "socket.io-client": "^4.0.0"
  },
  "devDependencies": {
    "@types/react": "^18.0.0",
    "@types/react-dom": "^18.0.0",
    "@vitejs/plugin-react": "^4.0.0",
    "autoprefixer": "^10.0.0",
    "postcss": "^8.0.0",
    "tailwindcss": "^3.0.0",
    "typescript": "^5.0.0",
    "vite": "^5.0.0"
  }
}
```

## 5. `client/tailwind.config.ts`

```typescript
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg:      '#08080f',
        card:    '#111120',
        surface: '#1a1a2e',
        border:  '#2a2a45',
        muted:   '#8888aa',
        ng:      '#00ff87',   // neon green
        np:      '#b44fff',   // neon purple
        nb:      '#00d4ff',   // neon blue
        nk:      '#ff2d9b',   // neon pink
        gold:    '#ffd700',
        danger:  '#ff4466',
      },
      boxShadow: {
        'glow-g': '0 0 18px rgba(0,255,135,.35)',
        'glow-p': '0 0 18px rgba(180,79,255,.35)',
        'glow-b': '0 0 18px rgba(0,212,255,.35)',
      },
    },
  },
  plugins: [],
} satisfies Config
```

## 6. `server/package.json`

```json
{
  "name": "@spotbeat/server",
  "private": true,
  "scripts": {
    "dev": "ts-node-dev --respawn --transpile-only src/index.ts"
  },
  "dependencies": {
    "@spotbeat/types": "*",
    "express": "^4.0.0",
    "socket.io": "^4.0.0",
    "cors": "^2.0.0",
    "axios": "^1.0.0"
  },
  "devDependencies": {
    "@types/express": "^4.0.0",
    "@types/cors": "^2.0.0",
    "@types/node": "^20.0.0",
    "ts-node-dev": "^2.0.0",
    "typescript": "^5.0.0"
  }
}
```

## 7. Minimal stubs

### `client/src/main.tsx`
```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './App'
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
```

### `client/src/index.css`
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

body { background: #08080f; color: #f0f0ff; }
```

### `server/src/index.ts`
```typescript
import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'

const app = express()
app.use(cors({ origin: 'http://localhost:5173' }))

const httpServer = createServer(app)
const io = new Server(httpServer, { cors: { origin: 'http://localhost:5173' } })

io.on('connection', (socket) => {
  console.log('connected', socket.id)
})

httpServer.listen(3001, () => console.log('server on :3001'))
```

## Definition of Done
- `npm install` runs from repo root with no errors
- `npm run dev` starts both Vite (port 5173) and server (port 3001)
- `npm run typecheck` passes with no errors
- `import type { Room } from '@spotbeat/types'` resolves in both client and server TypeScript
