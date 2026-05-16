import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { EV, GameSettings, UpdateSettingsPayload, KickPlayerPayload } from '@spotbeat/types'
import { socket } from '../lib/socket'
import { useGame } from '../context/GameContext'
import { getAccessToken, openSpotifyAuthPopup, fetchPlaylistTracks, clearSpotifyTokens } from '../lib/spotify'
import PageShell from '../components/layout/PageShell'
import Logo from '../components/layout/Logo'

export default function Lobby() {
  const { roomId } = useParams<{ roomId: string }>()
  const navigate = useNavigate()
  const { state } = useGame()
  const room = state.room

  const myPlayer = room?.players.find(p => p.id === state.myPlayerId) ?? null
  const isHost = myPlayer?.isHost ?? false

  // Local settings state (synced from room)
  const [settings, setSettings] = useState<GameSettings>({
    guessTime: 30,
    clipDuration: 30,
    winCount: 10,
    gameMode: 'steal',
    tokenAwardMode: 'per-field',
    stealTime: 15,
  })

  // Sync settings from room when it arrives
  useEffect(() => {
    if (room?.settings) {
      setSettings(room.settings)
    }
  }, [room?.settings])

  // Clear loading spinner when room confirms playlist loaded
  useEffect(() => {
    if ((room?.playlist.length ?? 0) > 0) {
      setLoadingPlaylist(false)
    }
  }, [room?.playlist.length])

  // Spotify link state — re-checked after popup closes
  const [spotifyLinked, setSpotifyLinked] = useState(!!getAccessToken())

  async function connectSpotify() {
    try {
      await openSpotifyAuthPopup()
      setSpotifyLinked(true)
    } catch (err) {
      console.error('Spotify auth failed:', err)
    }
  }

  // Playlist URL input
  const [playlistUrl, setPlaylistUrl] = useState('')
  const [loadingPlaylist, setLoadingPlaylist] = useState(false)
  const [loadError, setLoadError] = useState('')

  // Listen for GAME_STARTED → navigate to game; KICKED → navigate home
  useEffect(() => {
    function onGameStarted() {
      navigate(`/room/${roomId}/game`)
    }
    function onKicked() {
      navigate('/')
    }
    function onLoadError({ message }: { message: string }) {
      setLoadingPlaylist(false)
      setLoadError(message)
    }
    socket.on(EV.GAME_STARTED, onGameStarted)
    socket.on(EV.KICKED, onKicked)
    socket.on('load-playlist-error', onLoadError)
    return () => {
      socket.off(EV.GAME_STARTED, onGameStarted)
      socket.off(EV.KICKED, onKicked)
      socket.off('load-playlist-error', onLoadError)
    }
  }, [roomId, navigate])

  function emitSettings(patch: Partial<GameSettings>) {
    const updated = { ...settings, ...patch }
    setSettings(updated)
    const payload: UpdateSettingsPayload = { settings: patch }
    socket.emit(EV.UPDATE_SETTINGS, payload)
  }

  async function handleLoadPlaylist() {
    if (!playlistUrl.trim()) return
    setLoadError('')
    setLoadingPlaylist(true)
    try {
      const tracks = await fetchPlaylistTracks(playlistUrl.trim())
      socket.emit(EV.LOAD_PLAYLIST, { playlistUrl: playlistUrl.trim(), tracks })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load playlist'
      setLoadError(msg)
      if (msg.includes('session expired')) { clearSpotifyTokens(); setSpotifyLinked(false) }
      setLoadingPlaylist(false)
    }
  }

  function handleStartGame() {
    socket.emit(EV.START_GAME)
  }

  const playlistLoaded = (room?.playlist.length ?? 0) > 0

  function handleKick(playerId: string) {
    const payload: KickPlayerPayload = { playerId }
    socket.emit(EV.KICK_PLAYER, payload)
  }

  return (
    <PageShell>
      <div className="py-8 flex flex-col gap-8 max-w-xl mx-auto relative">
        {/* Leave button */}
        <button
          onClick={() => { socket.emit(EV.LEAVE_ROOM); navigate('/') }}
          className="absolute top-0 right-0 text-muted text-sm border border-border
                     hover:border-danger hover:text-danger rounded-lg px-3 py-1.5 transition-all"
        >
          Leave Room
        </button>

        {/* Header */}
        <div className="flex flex-col items-center gap-2">
          <Logo size="md" />
          <p className="text-muted text-sm">Lobby</p>
        </div>

        {/* Room code */}
        <div className="bg-card border border-border rounded-xl p-6 flex flex-col items-center gap-2">
          <p className="text-muted text-sm uppercase tracking-widest">Room Code</p>
          <p className="font-mono text-5xl font-black text-ng tracking-widest select-all">{roomId}</p>
          <p className="text-muted text-xs">Share this code with your friends</p>
        </div>

        {/* Players */}
        <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-4">
          <h2 className="text-white font-bold text-base">Players ({room?.players.length ?? 0})</h2>
          <ul className="flex flex-col gap-2">
            {room?.players.map(player => (
              <li key={player.id} className="flex items-center gap-3 min-h-[44px]">
                <span className="w-2 h-2 rounded-full bg-ng shadow-glow-g flex-shrink-0" />
                <span className="text-white font-medium flex-1">{player.name}</span>
                {player.isHost && (
                  <span className="text-xs bg-np/20 text-np border border-np/40 rounded px-2 py-0.5 font-semibold">
                    Host
                  </span>
                )}
                {player.id === state.myPlayerId && (
                  <span className="text-xs text-muted">(you)</span>
                )}
                {isHost && !player.isHost && player.id !== state.myPlayerId && (
                  <button
                    onClick={() => handleKick(player.id)}
                    className="text-danger text-xs border border-danger/40 rounded px-2 py-0.5
                               hover:bg-danger/10 transition-all"
                  >
                    Kick
                  </button>
                )}
              </li>
            ))}
            {!room && (
              <li className="text-muted text-sm">Connecting...</li>
            )}
          </ul>
        </div>

        {/* Spotify connect — shown to all players */}
        <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-4">
          <h2 className="text-white font-bold text-base">🎵 Spotify Playback</h2>
          {spotifyLinked ? (
            <div className="text-ng text-sm font-bold">✓ Spotify connected — you'll hear audio in-game</div>
          ) : (
            <>
              <p className="text-muted text-sm">Connect Spotify Premium to hear songs during the game.</p>
              <button
                onClick={connectSpotify}
                className="min-h-[44px] w-full bg-ng text-bg font-bold rounded-lg px-4 hover:shadow-glow-g transition-all text-sm"
              >
                Connect Spotify
              </button>
            </>
          )}
        </div>

        {/* Host controls */}
        {isHost ? (
          <>
            {/* Playlist loader */}
            <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-white font-bold text-base">Playlist</h2>
                {playlistLoaded && (
                  <span className="text-xs bg-ng/20 text-ng border border-ng/40 rounded px-2 py-0.5 font-semibold">
                    ✓ {room?.playlist.length} tracks loaded
                  </span>
                )}
              </div>
              {!spotifyLinked ? (
                <>
                  <p className="text-muted text-sm">Connect Spotify above to load a playlist.</p>
                </>
              ) : (
                <>
                  {!playlistLoaded && (
                    <p className="text-muted text-sm">Paste a Spotify playlist URL to load tracks.</p>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="https://open.spotify.com/playlist/..."
                      value={playlistUrl}
                      onChange={e => setPlaylistUrl(e.target.value)}
                      className="flex-1 min-h-[44px] bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-muted text-base focus:outline-none focus:border-ng transition-all"
                    />
                    <button
                      onClick={handleLoadPlaylist}
                      disabled={loadingPlaylist || !playlistUrl.trim()}
                      className="min-h-[44px] min-w-[44px] bg-surface border border-ng text-ng font-semibold rounded-lg px-4 hover:bg-ng hover:text-bg transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                    >
                      {loadingPlaylist ? '...' : 'Load'}
                    </button>
                  </div>
                  {loadError && (
                    <p className="text-danger text-sm">{loadError}</p>
                  )}
                </>
              )}
            </div>

            {/* Settings */}
            <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-6">
              <h2 className="text-white font-bold text-base">Settings</h2>

              {/* Guess time */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <label className="text-sm text-white font-medium">Guess Time</label>
                  <span className="text-ng font-bold text-sm">{settings.guessTime}s</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  step={5}
                  value={settings.guessTime}
                  onChange={e => emitSettings({ guessTime: Number(e.target.value) })}
                  className="w-full accent-ng h-2 rounded-full cursor-pointer"
                />
                <div className="flex justify-between text-muted text-xs">
                  <span>10s</span>
                  <span>90s</span>
                </div>
                <p className="text-muted text-xs">Total time to place the card (server countdown)</p>
              </div>

              {/* Song clip duration */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <label className="text-sm text-white font-medium">Song Clip</label>
                  <span className="text-ng font-bold text-sm">{settings.clipDuration}s</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={settings.clipDuration}
                  onChange={e => emitSettings({ clipDuration: Number(e.target.value) })}
                  className="w-full accent-ng h-2 rounded-full cursor-pointer"
                />
                <div className="flex justify-between text-muted text-xs">
                  <span>5s</span>
                  <span>60s</span>
                </div>
                <p className="text-muted text-xs">How many seconds of the song plays per turn (can pause/restart)</p>
              </div>

              {/* Win count */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <label className="text-sm text-white font-medium">Cards to Win</label>
                  <span className="text-ng font-bold text-sm">{settings.winCount}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={20}
                  step={1}
                  value={settings.winCount}
                  onChange={e => emitSettings({ winCount: Number(e.target.value) })}
                  className="w-full accent-ng h-2 rounded-full cursor-pointer"
                />
                <div className="flex justify-between text-muted text-xs">
                  <span>5</span>
                  <span>20</span>
                </div>
              </div>

              {/* Game mode */}
              <div className="flex flex-col gap-2">
                <label className="text-sm text-white font-medium">Game Mode</label>
                <div className="flex flex-col gap-2">
                  {(['steal', 'own', 'race'] as const).map(mode => (
                    <label key={mode} className="flex items-center gap-3 min-h-[44px] cursor-pointer group">
                      <input
                        type="radio"
                        name="gameMode"
                        value={mode}
                        checked={settings.gameMode === mode}
                        onChange={() => emitSettings({ gameMode: mode })}
                        className="accent-ng w-4 h-4"
                      />
                      <div>
                        <span className="text-white font-medium capitalize">{mode}</span>
                        <p className="text-muted text-xs">
                          {mode === 'steal' && 'Other players can steal cards by placing tokens'}
                          {mode === 'own' && 'Players place tokens on their own timeline for extra attempts'}
                          {mode === 'race' && 'Everyone competes to guess simultaneously'}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Steal window (steal mode only) */}
              {settings.gameMode === 'steal' && (
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between items-center">
                    <label className="text-sm text-white font-medium">Steal Window</label>
                    <span className="text-ng font-bold text-sm">{settings.stealTime}s</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={30}
                    step={1}
                    value={settings.stealTime}
                    onChange={e => emitSettings({ stealTime: Number(e.target.value) })}
                    className="w-full accent-ng h-2 rounded-full cursor-pointer"
                  />
                  <div className="flex justify-between text-muted text-xs">
                    <span>3s</span>
                    <span>30s</span>
                  </div>
                  <p className="text-muted text-xs">Time rivals have to place steal tokens after active player locks in</p>
                </div>
              )}

              {/* Token award mode — not applicable in race mode */}
              {settings.gameMode !== 'race' && (
                <div className="flex flex-col gap-2">
                  <label className="text-sm text-white font-medium">Token Award</label>
                  <div className="flex flex-col gap-2">
                    {(['per-field', 'both-correct'] as const).map(mode => (
                      <label key={mode} className="flex items-center gap-3 min-h-[44px] cursor-pointer">
                        <input
                          type="radio"
                          name="tokenAwardMode"
                          value={mode}
                          checked={settings.tokenAwardMode === mode}
                          onChange={() => emitSettings({ tokenAwardMode: mode })}
                          className="accent-ng w-4 h-4"
                        />
                        <div>
                          <span className="text-white font-medium">
                            {mode === 'per-field' ? 'Per Field' : 'Both Correct'}
                          </span>
                          <p className="text-muted text-xs">
                            {mode === 'per-field' && 'Correct name +1 token, correct artist +1 token (up to 2)'}
                            {mode === 'both-correct' && 'Both name AND artist correct → +1 token only'}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Start game button */}
            {(() => {
              const playerCount = room?.players.length ?? 0
              const trackCount = room?.playlist.length ?? 0
              const minTracks = playerCount + 2
              const notEnoughTracks = trackCount > 0 && trackCount < minTracks
              const soloPlay = playerCount === 1
              return (
                <>
                  <button
                    onClick={handleStartGame}
                    disabled={!playlistLoaded || notEnoughTracks}
                    className="min-h-[44px] w-full bg-ng text-bg font-black text-lg rounded-xl py-3 hover:shadow-glow-g transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Start Game
                  </button>
                  {!playlistLoaded && (
                    <p className="text-muted text-sm text-center -mt-4">Load a playlist first to start the game.</p>
                  )}
                  {notEnoughTracks && (
                    <p className="text-danger text-sm text-center -mt-4">
                      Need more tracks (min {minTracks} for this lobby)
                    </p>
                  )}
                  {soloPlay && playlistLoaded && !notEnoughTracks && (
                    <p className="text-muted text-sm text-center -mt-4">
                      Playing solo — share the room code to invite friends
                    </p>
                  )}
                </>
              )
            })()}
          </>
        ) : (
          /* Non-host waiting message */
          <div className="bg-card border border-border rounded-xl p-6 flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-ng border-t-transparent animate-spin" />
            <p className="text-muted text-sm text-center">Waiting for the host to start the game...</p>
          </div>
        )}
      </div>
    </PageShell>
  )
}
