import type { Track } from '@spotbeat/types'

const CLIENT_ID    = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string
const REDIRECT_URI = import.meta.env.VITE_REDIRECT_URI as string
const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ')

// ── PKCE helpers ───────────────────────────────────────────────────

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

// ── Token storage (localStorage — shared across popup + main window) ──

export function clearSpotifyTokens(): void {
  localStorage.removeItem('spotify_access')
  localStorage.removeItem('spotify_refresh')
  localStorage.removeItem('spotify_expiry')
}

function storeTokens(access: string, refresh: string, expiresIn: number): void {
  localStorage.setItem('spotify_access',  access)
  localStorage.setItem('spotify_refresh', refresh)
  localStorage.setItem('spotify_expiry',  String(Date.now() + expiresIn * 1000))
}

export function getAccessToken(): string | null {
  const token = localStorage.getItem('spotify_access')
  return token && token !== 'undefined' ? token : null
}

// ── Auth ───────────────────────────────────────────────────────────

async function buildAuthParams(): Promise<string> {
  const verifier  = generateCodeVerifier()
  const challenge = base64urlEncode(await sha256(verifier))
  localStorage.setItem('pkce_verifier', verifier)
  return new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT_URI,
    scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge,
    show_dialog: 'true',
  }).toString()
}

// Full-page redirect fallback (kept for non-popup contexts)
export async function redirectToSpotifyLogin(): Promise<void> {
  const params = await buildAuthParams()
  window.location.href = `https://accounts.spotify.com/authorize?${params}`
}

// Opens auth in a popup; resolves when tokens appear in localStorage.
export async function openSpotifyAuthPopup(): Promise<void> {
  const params = await buildAuthParams()
  return new Promise((resolve, reject) => {
    const popup = window.open(
      `https://accounts.spotify.com/authorize?${params}`,
      'spotify-auth',
      'width=500,height=700,scrollbars=yes'
    )
    if (!popup) { reject(new Error('Popup blocked — allow popups for this site')); return }
    const timer = setInterval(() => {
      if (popup.closed) {
        clearInterval(timer)
        getAccessToken() ? resolve() : reject(new Error('Auth cancelled'))
      }
    }, 300)
  })
}

// Called by AuthCallback — localStorage is shared so no window.opener needed.
export async function handleAuthCallback(code: string): Promise<void> {
  const verifier = localStorage.getItem('pkce_verifier') ?? ''
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID, grant_type: 'authorization_code',
      code, redirect_uri: REDIRECT_URI, code_verifier: verifier,
    }),
  })
  const data = await res.json() as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
  if (!data.access_token) {
    throw new Error(`Spotify token exchange failed: ${data.error ?? 'no access_token'}`)
  }
  storeTokens(data.access_token, data.refresh_token!, data.expires_in!)
}

export async function ensureFreshToken(): Promise<string> {
  const expiry = parseInt(localStorage.getItem('spotify_expiry') ?? '0', 10)
  if (Date.now() < expiry - 60_000) return getAccessToken()!
  const refresh = localStorage.getItem('spotify_refresh')
  if (!refresh) throw new Error('Not authenticated with Spotify')
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: CLIENT_ID }),
  })
  const data = await res.json() as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
  if (!data.access_token) {
    clearSpotifyTokens()
    throw new Error('Spotify session expired — please reconnect')
  }
  storeTokens(data.access_token, data.refresh_token ?? refresh, data.expires_in!)
  return data.access_token
}

// ── Autocomplete ───────────────────────────────────────────────────

const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>()
const abortControllers = new Map<string, AbortController>()

interface SpotifySearchResult {
  tracks?: { items: { name: string }[] }
  artists?: { items: { name: string }[] }
}

async function spotifySearch(query: string, type: 'track' | 'artist', limit = 8): Promise<string[]> {
  if (!query.trim()) return []
  const token = await ensureFreshToken()
  abortControllers.get(type)?.abort()
  const controller = new AbortController()
  abortControllers.set(type, controller)
  const params = new URLSearchParams({ q: query, type, limit: String(limit) })
  try {
    const res = await fetch(`https://api.spotify.com/v1/search?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
    const data = await res.json() as SpotifySearchResult
    if (type === 'track') return (data.tracks?.items ?? []).map(t => t.name)
    return (data.artists?.items ?? []).map(a => a.name)
  } catch (e) {
    if ((e as Error).name === 'AbortError') return []
    throw e
  }
}

export function searchSongNames(query: string, callback: (names: string[]) => void): void {
  clearTimeout(debounceTimers.get('song'))
  debounceTimers.set('song', setTimeout(async () => {
    try {
      const results = await spotifySearch(query, 'track')
      const q = query.toLowerCase().trim()
      callback(results.filter(name => name.toLowerCase().includes(q)))
    } catch { callback([]) }
  }, 300))
}

export function searchArtists(query: string, callback: (names: string[]) => void): void {
  clearTimeout(debounceTimers.get('artist'))
  debounceTimers.set('artist', setTimeout(async () => {
    try { callback(await spotifySearch(query, 'artist')) } catch { callback([]) }
  }, 300))
}

// ── Playlist fetch ─────────────────────────────────────────────────

interface SpotifyClientTrackItem {
  id: string; name: string
  artists: { name: string }[]
  album: { images: { url: string }[]; release_date: string }
  uri: string
}
interface SpotifyClientTracksPage {
  next: string | null
  items: { item: SpotifyClientTrackItem | null; is_local?: boolean }[]
}

function extractPlaylistId(url: string): string {
  const uriMatch = url.match(/^spotify:playlist:([A-Za-z0-9]+)$/)
  if (uriMatch) return uriMatch[1]
  const urlMatch = url.match(/playlist\/([A-Za-z0-9]+)/)
  if (urlMatch) return urlMatch[1]
  throw new Error('Invalid playlist URL or URI')
}

function mapClientTracks(items: SpotifyClientTracksPage['items']): Track[] {
  return items.flatMap(item => {
    const t = item.item
    if (!t || !t.id || item.is_local) return []
    return [{
      id: t.id, name: t.name,
      artist: t.artists[0]?.name ?? 'Unknown',
      albumArtUrl: t.album.images[0]?.url ?? '',
      year: parseInt(t.album.release_date?.slice(0, 4) ?? '0', 10),
      uri: t.uri,
    }]
  })
}

export async function fetchPlaylistTracks(playlistUrl: string): Promise<Track[]> {
  const id = extractPlaylistId(playlistUrl)
  const token = await ensureFreshToken()

  async function getTracksPage(url: string): Promise<SpotifyClientTracksPage> {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (res.status === 401) { clearSpotifyTokens(); throw new Error('Spotify session expired — please reconnect') }
    if (!res.ok) throw new Error(`Spotify ${res.status}: ${await res.text()}`)
    return res.json() as Promise<SpotifyClientTracksPage>
  }

  // Try the dedicated /tracks endpoint first
  try {
    const first = await getTracksPage(`https://api.spotify.com/v1/playlists/${id}/items?limit=100`)
    const tracks = mapClientTracks(first.items)
    let next = first.next
    while (next) {
      const page = await getTracksPage(next)
      tracks.push(...mapClientTracks(page.items))
      next = page.next
    }
    return tracks
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // If blocked, fall back to the base playlist endpoint which embeds the first page
    if (!msg.includes('403')) throw err
  }

  const res = await fetch(`https://api.spotify.com/v1/playlists/${id}`, {
    headers: { Authorization: `Bearer ${token}` }
  })
  if (res.status === 401) { clearSpotifyTokens(); throw new Error('Spotify session expired — please reconnect') }
  if (!res.ok) throw new Error(`Spotify ${res.status}: ${await res.text()}`)
  const data = await res.json() as { items?: SpotifyClientTracksPage }
  if (!data.items) throw new Error('Playlist tracks not accessible — make sure the playlist is public or you own it')
  return mapClientTracks(data.items.items)
}

// ── Web Playback SDK ───────────────────────────────────────────────

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady: () => void
    Spotify: { Player: new (opts: unknown) => SpotifyPlayer }
  }
}

interface SpotifyPlayer {
  addListener(event: string, cb: (data: { device_id: string }) => void): void
  connect(): Promise<boolean>
  disconnect(): void
}

let playerInstance: SpotifyPlayer | null = null
let deviceId: string | null = null

export function initPlaybackSDK(): Promise<void> {
  return new Promise((resolve) => {
    if (deviceId) { resolve(); return }
    const script = document.createElement('script')
    script.src = 'https://sdk.scdn.co/spotify-player.js'
    document.body.appendChild(script)
    window.onSpotifyWebPlaybackSDKReady = async () => {
      playerInstance = new window.Spotify.Player({
        name: 'BeatSpot',
        getOAuthToken: async (cb: (t: string) => void) => cb(await ensureFreshToken()),
        volume: 0.8,
      })
      playerInstance.addListener('ready', ({ device_id }) => {
        deviceId = device_id
        resolve()
      })
      playerInstance.connect()
    }
    if (typeof window.Spotify !== 'undefined') {
      window.onSpotifyWebPlaybackSDKReady()
    }
  })
}

export async function playTrack(uri: string): Promise<void> {
  if (!deviceId) throw new Error('Playback SDK not ready')
  const token = await ensureFreshToken()
  const res = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: [uri] }),
  })
  if (res.status === 403) throw new Error('Spotify Premium required')
}

export async function stopPlayback(): Promise<void> {
  if (!deviceId) return
  const token = await ensureFreshToken()
  await fetch(`https://api.spotify.com/v1/me/player/pause?device_id=${deviceId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
  })
}
