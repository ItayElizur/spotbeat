import { Track } from '@spotbeat/types'

export function isValidPlacement(timeline: Track[], card: Track, position: number): boolean {
  const len = timeline.length
  if (position < 0 || position > len) return false
  const before = timeline[position - 1]
  const after = timeline[position]
  if (before && card.year < before.year) return false
  if (after && card.year > after.year) return false
  return true
}

export function normalise(s: string): string {
  return s.trim().toLowerCase().replace(/^the\s+/i, '')
}

export function matchesName(guess: string, track: Track): boolean {
  return normalise(guess) === normalise(track.name)
}

export function matchesArtist(guess: string, track: Track): boolean {
  return normalise(guess) === normalise(track.artist)
}
