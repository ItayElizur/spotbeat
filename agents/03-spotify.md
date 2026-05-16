# Agent 03 — Spotify Integration

## Dependencies
- Agent 00 complete (types)
- Agent 02 complete (client shell, `socket.ts` exists, `GameProvider` exists)

## Goal
Implement `client/src/lib/spotify.ts` — the complete Spotify integration layer:
1. PKCE OAuth flow
2. Playlist track fetch (host only)
3. Live search autocomplete (`GET /v1/search`) for song name and artist fields
4. Web Playback SDK initialisation and playback control
5. Token refresh

This module is imported by the Lobby page (playlist loading) and the GuessPanel component (autocomplete + playback).

## File to Create

```
client/src/lib/spotify.ts
```

Also add environment variable handling in `client/.env.example`:
```
VITE_SPOTIFY_CLIENT_ID=your_client_id_here
VITE_REDIRECT_URI=http://localhost:5173/auth/callback
```

---

## Full Implementation

```typescript
// client/src/lib/spotify.ts

const CLIENT_ID   = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string
const REDIRECT_URI = import.meta.env.VITE_REDIRECT_URI as string
const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'playlist-read-public',
  'playlist-read-collaborative',
].join(' ')

// ── PKCE Helpers ────────────────────────────────────────────────

function base64urlEncode(buffer: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

async function sha256(plain: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain))
}

function generateCodeVerifier(): string {
  const arr = new Uint8Array(32)
  crypto.getRandomValues(arr)
  return base64urlEncode(arr.buffer)
}

// ── Auth ────────────────────────────────────────────────────────

export async function redirectToSpotifyLogin(): Promise<void> {
  const verifier  = generateCodeVerifier()
  const challenge = base64urlEncode(await sha256(verifier))
  sessionStorage.setItem('pkce_verifier', verifier)

  const params = new URLSearchParams({
    client_id:             CLIENT_ID,
    response_type:         'code',
    redirect_uri:          REDIRECT_URI,
    scope:                 SCOPES,
    code_challenge_method: 'S256',
    code_challenge:        challenge,
  })
  window.location.href = `https://accounts.spotify.com/authorize?${params}`
}

export async function handleAuthCallback(code: string): Promise<void> {
  const verifier = sessionStorage.getItem('pkce_verifier') ?? ''
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id:     CLIENT_ID,
      grant_type:    'authorization_code',
      code,
      redirect_uri:  REDIRECT_URI,
      code_verifier: verifier,
    }),
  })
  const data = await res.json()
  storeTokens(data.access_token, data.refresh_token, data.expires_in)
}

function storeTokens(access: string, refresh: string, expiresIn: number): void {
  sessionStorage.setItem('spotify_access',  access)
  sessionStorage.setItem('spotify_refresh', refresh)
  sessionStorage.setItem('spotify_expiry',  String(Date.now() + expiresIn * 1000))
}

export function getAccessToken(): string | null {
  return sessionStorage.getItem('spotify_access')
}

export async function ensureFreshToken(): Promise<string> {
  const expiry = parseInt(sessionStorage.getItem('spotify_expiry') ?? '0', 10)
  if (Date.now() < expiry - 60_000) return getAccessToken()!

  const refresh = sessionStorage.getItem('spotify_refresh')
  if (!refresh) throw new Error('Not authenticated')

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: CLIENT_ID }),
  })
  const data = await res.json()
  storeTokens(data.access_token, data.refresh_token ?? refresh, data.expires_in)
  return data.access_token
}

// ── Autocomplete (Spotify Search API) ───────────────────────────
// Searches the ENTIRE Spotify catalog — not just the loaded playlist.
// Returns only bare names; year/artist/album are stripped.

const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>()

async function spotifySearch(query: string, type: 'track' | 'artist', limit = 8): Promise<string[]> {
  if (!query.trim()) return []
  const token = await ensureFreshToken()
  const params = new URLSearchParams({ q: query, type, limit: String(limit) })
  const res = await fetch(`https://api.spotify.com/v1/search?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await res.json()
  if (type === 'track') {
    return (data.tracks?.items ?? []).map((t: any) => t.name as string)
  }
  return (data.artists?.items ?? []).map((a: any) => a.name as string)
}

/** Debounced: returns song name suggestions after 300ms idle. Strips all metadata. */
export function searchSongNames(query: string, callback: (names: string[]) => void): void {
  clearTimeout(debounceTimers.get('song'))
  debounceTimers.set('song', setTimeout(async () => {
    try { callback(await spotifySearch(query, 'track')) } catch { callback([]) }
  }, 300))
}

/** Debounced: returns artist name suggestions after 300ms idle. Strips all metadata. */
export function searchArtists(query: string, callback: (names: string[]) => void): void {
  clearTimeout(debounceTimers.get('artist'))
  debounceTimers.set('artist', setTimeout(async () => {
    try { callback(await spotifySearch(query, 'artist')) } catch { callback([]) }
  }, 300))
}

// ── Web Playback SDK ─────────────────────────────────────────────
// The SDK is loaded dynamically (Spotify requires a script tag, not npm).

declare global { interface Window { onSpotifyWebPlaybackSDKReady: () => void; Spotify: any } }

let playerInstance: any = null
let deviceId: string | null = null

export function initPlaybackSDK(): Promise<void> {
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://sdk.scdn.co/spotify-player.js'
    document.body.appendChild(script)

    window.onSpotifyWebPlaybackSDKReady = async () => {
      const token = await ensureFreshToken()
      playerInstance = new window.Spotify.Player({
        name: 'SpotBeat',
        getOAuthToken: async (cb: (t: string) => void) => cb(await ensureFreshToken()),
        volume: 0.8,
      })
      playerInstance.addListener('ready', ({ device_id }: { device_id: string }) => {
        deviceId = device_id
        resolve()
      })
      playerInstance.connect()
    }
  })
}

export async function playTrack(uri: string): Promise<void> {
  if (!deviceId) throw new Error('Playback SDK not ready')
  const token = await ensureFreshToken()
  await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: [uri] }),
  })
}

export async function stopPlayback(): Promise<void> {
  if (!deviceId) return
  const token = await ensureFreshToken()
  await fetch(`https://api.spotify.com/v1/me/player/pause?device_id=${deviceId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
  })
}
```

---

## Auth Callback Route

Add a `/auth/callback` route to React Router in `App.tsx` that:
1. Reads `?code=` from `window.location.search`
2. Calls `handleAuthCallback(code)`
3. Redirects to wherever the user was going (store intended path in `sessionStorage` before the redirect)

```tsx
// client/src/pages/AuthCallback.tsx
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { handleAuthCallback } from '../lib/spotify'

export default function AuthCallback() {
  const navigate = useNavigate()
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('code')
    if (code) handleAuthCallback(code).then(() => navigate(sessionStorage.getItem('auth_return') ?? '/'))
  }, [])
  return <div className="flex items-center justify-center h-screen text-muted">Connecting to Spotify…</div>
}
```

---

## Lobby Integration (playlist loading)

In `Lobby.tsx` the host's playlist URL input should:
1. On paste/submit, emit `load-playlist` socket event — the **server** fetches tracks using the host's token (host must pass their access token along with the event payload)
2. Display "✓ N tracks loaded" badge on success
3. Server stores the track list in the Room; `room-updated` updates all clients

Adjust `LoadPlaylistPayload` usage: `{ playlistUrl, accessToken }` — the server needs the token to call the Spotify Web API.

---

## Definition of Done
- `redirectToSpotifyLogin()` redirects to Spotify; after login, `handleAuthCallback` stores tokens
- `ensureFreshToken()` silently refreshes when within 60s of expiry
- `searchSongNames('shape of')` returns an array of track name strings with no artist/year/album
- `searchArtists('ed sh')` returns an array of artist name strings only
- `initPlaybackSDK()` resolves and `playTrack(uri)` plays audio in the browser (Spotify Premium account required to test)
- `stopPlayback()` pauses without error
