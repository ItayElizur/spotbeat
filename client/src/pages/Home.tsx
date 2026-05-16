import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { EV, RoomUpdatedPayload, RoomClientView } from '@spotbeat/types'
import { socket } from '../lib/socket'
import { useGame } from '../context/GameContext'
import PageShell from '../components/layout/PageShell'
import Logo from '../components/layout/Logo'

export default function Home() {
  const navigate = useNavigate()
  const { dispatch } = useGame()

  // shared name input
  const [name, setName] = useState('')

  // join-room specific
  const [roomCode, setRoomCode] = useState('')

  // loading states
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)

  const pendingCleanupRef = useRef<(() => void) | null>(null)

  // error messages
  const [createError, setCreateError] = useState('')
  const [joinError, setJoinError] = useState('')

  const handleCreateRoom = useCallback(() => {
    if (!name.trim()) {
      setCreateError('Please enter your name.')
      return
    }
    pendingCleanupRef.current?.()
    setCreateError('')
    setCreating(true)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function onRoomUpdated(payload: any) {
      clearTimeout(timeout)
      pendingCleanupRef.current = null
      const { room } = payload as RoomUpdatedPayload
      const myPlayer = room.players[0]
      if (myPlayer) {
        sessionStorage.setItem('playerId', myPlayer.id)
        dispatch({ type: 'SET_PLAYER_ID', playerId: myPlayer.id })
      }
      setCreating(false)
      navigate(`/room/${room.id}`)
    }

    const timeout = setTimeout(() => {
      socket.off(EV.ROOM_UPDATED, onRoomUpdated)
      pendingCleanupRef.current = null
      setCreating(false)
      setCreateError('Connection timeout — please try again')
    }, 10000)

    pendingCleanupRef.current = () => {
      clearTimeout(timeout)
      socket.off(EV.ROOM_UPDATED, onRoomUpdated)
    }
    socket.once(EV.ROOM_UPDATED, onRoomUpdated)
    socket.emit(EV.CREATE_ROOM, { playerName: name.trim() })
  }, [name, dispatch, navigate])

  const handleJoinRoom = useCallback(() => {
    if (!name.trim()) {
      setJoinError('Please enter your name.')
      return
    }
    if (roomCode.length !== 4) {
      setJoinError('Room code must be 4 letters.')
      return
    }
    pendingCleanupRef.current?.()
    setJoinError('')
    setJoining(true)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function onRoomUpdated(payload: any) {
      clearTimeout(timeout)
      socket.off('join-room-error', onError)
      pendingCleanupRef.current = null
      const { room } = payload as RoomUpdatedPayload
      const myPlayer = room.players[room.players.length - 1]
      if (myPlayer) {
        sessionStorage.setItem('playerId', myPlayer.id)
        dispatch({ type: 'SET_PLAYER_ID', playerId: myPlayer.id })
      }
      setJoining(false)
      if ((room as RoomClientView).phase === 'playing') {
        navigate(`/room/${room.id}/game`)
      } else {
        navigate(`/room/${room.id}`)
      }
    }

    function onError({ message }: { message: string }) {
      clearTimeout(timeout)
      socket.off(EV.ROOM_UPDATED, onRoomUpdated)
      pendingCleanupRef.current = null
      setJoining(false)
      setJoinError(message)
    }

    const timeout = setTimeout(() => {
      socket.off(EV.ROOM_UPDATED, onRoomUpdated)
      socket.off('join-room-error', onError)
      pendingCleanupRef.current = null
      setJoining(false)
      setJoinError('Connection timeout — please try again')
    }, 10000)

    pendingCleanupRef.current = () => {
      clearTimeout(timeout)
      socket.off(EV.ROOM_UPDATED, onRoomUpdated)
      socket.off('join-room-error', onError)
    }
    socket.once(EV.ROOM_UPDATED, onRoomUpdated)
    socket.once('join-room-error', onError)
    socket.emit(EV.JOIN_ROOM, { roomId: roomCode.toUpperCase(), playerName: name.trim() })
  }, [name, roomCode, dispatch, navigate])

  // Handle being kicked from a room
  useEffect(() => {
    function onKicked() { navigate('/') }
    socket.on(EV.KICKED, onKicked)
    return () => { socket.off(EV.KICKED, onKicked) }
  }, [navigate])

  // Cancel in-flight operation on unmount
  useEffect(() => {
    return () => { pendingCleanupRef.current?.(); pendingCleanupRef.current = null }
  }, [])

  return (
    <PageShell>
      <div className="flex flex-col items-center justify-center min-h-screen py-12 gap-8">
        {/* Logo */}
        <div className="flex flex-col items-center gap-3">
          <Logo size="lg" />
          <p className="text-muted text-sm text-center max-w-xs">
            A multiplayer Spotify timeline guessing game
          </p>
        </div>

        {/* Premium warning badge */}
        <div className="flex items-center gap-2 bg-card border border-border rounded-lg px-4 py-2 text-sm">
          <span className="text-gold">&#9888;</span>
          <span className="text-muted">
            <span className="text-white font-semibold">Spotify Premium required</span> for audio playback
          </span>
        </div>

        {/* Shared name input */}
        <div className="w-full max-w-sm">
          <label className="block text-sm text-muted mb-1" htmlFor="player-name">
            Your name
          </label>
          <input
            id="player-name"
            type="text"
            placeholder="Enter your name"
            maxLength={24}
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full min-h-[44px] bg-surface border border-border rounded-lg px-3 py-2 text-base text-white placeholder-muted focus:outline-none focus:border-ng focus:shadow-glow-g transition-all"
          />
        </div>

        <div className="w-full max-w-sm flex flex-col gap-6">
          {/* Create Room */}
          <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-4">
            <h2 className="text-lg font-bold text-white">Create Room</h2>
            <p className="text-muted text-sm">Start a new game and invite friends with your room code.</p>
            {createError && (
              <p className="text-danger text-sm">{createError}</p>
            )}
            <button
              onClick={handleCreateRoom}
              disabled={creating}
              className="w-full min-h-[44px] bg-ng text-bg font-bold rounded-lg px-6 py-2 hover:shadow-glow-g transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {creating ? 'Creating...' : 'Create Room'}
            </button>
          </div>

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 border-t border-border" />
            <span className="text-muted text-sm">or</span>
            <div className="flex-1 border-t border-border" />
          </div>

          {/* Join Room */}
          <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-4">
            <h2 className="text-lg font-bold text-white">Join Room</h2>
            <div>
              <label className="block text-sm text-muted mb-1" htmlFor="room-code">
                Room code
              </label>
              <input
                id="room-code"
                type="text"
                placeholder="e.g. BEAT"
                maxLength={4}
                value={roomCode}
                onChange={e => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                className="w-full min-h-[44px] bg-surface border border-border rounded-lg px-3 py-2 text-base text-white placeholder-muted uppercase tracking-widest focus:outline-none focus:border-nb focus:shadow-glow-b transition-all font-mono"
              />
            </div>
            {joinError && (
              <p className="text-danger text-sm">{joinError}</p>
            )}
            <button
              onClick={handleJoinRoom}
              disabled={joining}
              className="w-full min-h-[44px] bg-nb text-bg font-bold rounded-lg px-6 py-2 hover:shadow-glow-b transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {joining ? 'Joining...' : 'Join Game'}
            </button>
          </div>
        </div>
      </div>
    </PageShell>
  )
}
