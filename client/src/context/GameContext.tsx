import React, { createContext, useContext, useEffect, useReducer } from 'react'
import { EV, Player, RoomClientView, RoomUpdatedPayload } from '@spotbeat/types'
import { socket } from '../lib/socket'

// ── State ──────────────────────────────────────────────────────────────────

interface GameState {
  room: RoomClientView | null
  myPlayerId: string | null
}

// ── Actions ────────────────────────────────────────────────────────────────

type Action =
  | { type: 'ROOM_UPDATED'; room: RoomClientView }
  | { type: 'SET_PLAYER_ID'; playerId: string }
  | { type: 'RESET' }

// ── Reducer ────────────────────────────────────────────────────────────────

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'ROOM_UPDATED':
      return { ...state, room: action.room }
    case 'SET_PLAYER_ID':
      return { ...state, myPlayerId: action.playerId }
    case 'RESET':
      return { room: null, myPlayerId: null }
    default:
      return state
  }
}

// ── Context ────────────────────────────────────────────────────────────────

interface GameContextValue {
  state: GameState
  dispatch: React.Dispatch<Action>
}

const GameContext = createContext<GameContextValue | null>(null)

// ── Provider ───────────────────────────────────────────────────────────────

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    room: null,
    myPlayerId: sessionStorage.getItem('playerId'),
  })

  useEffect(() => {
    socket.connect()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function onRoomUpdated(payload: any) {
      const p = payload as RoomUpdatedPayload
      dispatch({ type: 'ROOM_UPDATED', room: p.room })
    }

    socket.on(EV.ROOM_UPDATED, onRoomUpdated)

    return () => {
      socket.off(EV.ROOM_UPDATED, onRoomUpdated)
      socket.disconnect()
    }
  }, [])

  return (
    <GameContext.Provider value={{ state, dispatch }}>
      {children}
    </GameContext.Provider>
  )
}

// ── Hooks ──────────────────────────────────────────────────────────────────

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame must be used inside <GameProvider>')
  return ctx
}

export function useMyPlayer(): Player | null {
  const { state } = useGame()
  if (!state.room || !state.myPlayerId) return null
  return state.room.players.find(p => p.id === state.myPlayerId) ?? null
}
