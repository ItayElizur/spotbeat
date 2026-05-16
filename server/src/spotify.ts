import axios from 'axios'
import { Track } from '@spotbeat/types'

const CLIENT_ID     = process.env.SPOTIFY_CLIENT_ID     ?? ''
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET ?? ''

interface SpotifyTrackItem {
  id: string
  name: string
  artists: { name: string }[]
  album: { images: { url: string }[]; release_date: string }
  uri: string
}
interface SpotifyTracksPage {
  next: string | null
  items: { item: SpotifyTrackItem | null; is_local?: boolean }[]
}
interface SpotifyPlaylist {
  items: SpotifyTracksPage | undefined
}

// ── Client credentials token (cached) ─────────────────────────────

let cachedToken: string | null = null
let tokenExpiresAt = 0

async function getClientToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken

  const res = await axios.post<{ access_token: string; expires_in: number }>(
    'https://accounts.spotify.com/api/token',
    new URLSearchParams({ grant_type: 'client_credentials' }),
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      auth: { username: CLIENT_ID, password: CLIENT_SECRET },
    }
  )
  cachedToken = res.data.access_token
  tokenExpiresAt = Date.now() + res.data.expires_in * 1000
  return cachedToken
}

// ── Playlist ID extraction ─────────────────────────────────────────

function extractPlaylistId(url: string): string {
  const uriMatch = url.match(/^spotify:playlist:([A-Za-z0-9]+)$/)
  if (uriMatch) return uriMatch[1]
  const urlMatch = url.match(/playlist\/([A-Za-z0-9]+)/)
  if (urlMatch) return urlMatch[1]
  throw new Error('Invalid playlist URL or URI')
}

// ── Fetch tracks ───────────────────────────────────────────────────

function mapTrackItems(items: SpotifyTracksPage['items'], tracks: Track[]): void {
  for (const item of items) {
    const t = item.item
    if (!t || !t.id || item.is_local) continue
    tracks.push({
      id: t.id,
      name: t.name,
      artist: t.artists[0]?.name ?? 'Unknown',
      albumArtUrl: (t.album.images[0]?.url ?? '').replace(/^http:\/\//, 'https://'),
      year: parseInt(t.album.release_date?.slice(0, 4) ?? '0', 10),
      uri: t.uri,
    })
  }
}

export async function fetchPlaylistTracks(playlistUrl: string, userToken?: string): Promise<Track[]> {
  const id    = extractPlaylistId(playlistUrl)
  // Prefer the user's own token — client credentials strips tracks in Development Mode.
  const token = userToken ?? await getClientToken()
  const tracks: Track[] = []

  console.log(`Fetching playlist ${id} using ${userToken ? 'user' : 'client-credentials'} token`)

  // Use the base playlist endpoint (embeds first page of tracks).
  // The /tracks sub-endpoint is blocked in Spotify Development Mode.
  const playlistRes = await axios.get<SpotifyPlaylist>(
    `https://api.spotify.com/v1/playlists/${id}`,
    { headers: { Authorization: `Bearer ${token}` } }
  ).catch((err) => {
    const body = err.response?.data
    throw new Error(`Spotify API ${err.response?.status ?? '?'}: ${JSON.stringify(body)}`)
  })

  const tracksPage = playlistRes.data.items
  if (!tracksPage) throw new Error('Playlist response missing items field — try reconnecting Spotify')
  mapTrackItems(tracksPage.items, tracks)

  // Paginate via the /items endpoint (replaces deprecated /tracks).
  // May be blocked in Development Mode; stop gracefully if so.
  let next: string | null = tracksPage.next
  while (next) {
    const currentUrl: string = next
    let page: SpotifyTracksPage | null = null
    try {
      const res = await axios.get<SpotifyTracksPage>(currentUrl, {
        headers: { Authorization: `Bearer ${token}` },
      })
      page = res.data
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: unknown } }
      if (axiosErr.response?.status === 403) break  // stop pagination if blocked
      const body = axiosErr.response?.data
      throw new Error(`Spotify API ${axiosErr.response?.status ?? '?'}: ${JSON.stringify(body)}`)
    }
    mapTrackItems(page.items, tracks)
    next = page.next
  }

  return tracks
}
