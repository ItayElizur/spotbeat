# Agent 04 — Game UI Components

## Dependencies
- Agent 00 complete (types, Tailwind tokens)
- Agent 02 complete (client shell, `useGame()`, `PageShell`)

## Goal
Build all reusable game UI components and wire them into `Game.tsx`. No server calls in this agent — use the socket events that already come through `GameContext`. The game page must work on mobile (375px) and desktop (1024px+).

## Files to Create / Modify

```
client/src/
  components/
    game/
      Timeline.tsx       ← horizontal card row with drop zones, centered
      CardSlot.tsx       ← single face-up or face-down card tile
      GuessPanel.tsx     ← song + artist inputs with live autocomplete
      TimerRing.tsx      ← SVG countdown ring
      AlbumArt.tsx       ← placeholder → Spotify art reveal
      PlayerSidebar.tsx  ← opponent mini-cards (desktop sidebar / mobile sheet)
      TokenBadge.tsx     ← token count display + "use token" trigger
      StealModal.tsx     ← full-screen token placement overlay
      RaceLeaderboard.tsx ← live guess status in Race mode
  pages/
    Game.tsx             ← main game view (replace stub)
```

---

## Design Reference
Open `plan.html` in a browser. Screens 3, 4, and 5 (desktop) and phone mockups 2, 3, 4 show every component in context. Match the visual exactly.

Color tokens (already in Tailwind config from agent 00):
- Active/selected: `border-ng shadow-glow-g`
- Token highlight: `border-gold text-gold`
- Race mode: `border-np shadow-glow-p`
- Danger/blocked: `border-danger opacity-40`

---

## `TimerRing.tsx`

SVG ring that depletes clockwise. Receives `secondsLeft` and `total` (default 30).

```tsx
interface Props { secondsLeft: number; total?: number }

export default function TimerRing({ secondsLeft, total = 30 }: Props) {
  const pct = secondsLeft / total
  const r = 22, circ = 2 * Math.PI * r
  const color = secondsLeft > 10 ? '#00ff87' : secondsLeft > 5 ? '#ffd700' : '#ff4466'
  const glow   = secondsLeft > 10 ? 'drop-shadow(0 0 6px #00ff87)' : secondsLeft > 5 ? 'drop-shadow(0 0 6px #ffd700)' : 'drop-shadow(0 0 6px #ff4466)'
  return (
    <div className="relative w-14 h-14 flex items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" width="56" height="56">
        <circle cx="28" cy="28" r={r} fill="none" stroke="#2a2a45" strokeWidth="3" />
        <circle cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="3"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)}
          style={{ transition: 'stroke-dashoffset 1s linear', filter: glow }} />
      </svg>
      <span className="font-black text-lg" style={{ color }}>{secondsLeft}</span>
    </div>
  )
}
```

---

## `AlbumArt.tsx`

Shows a neon placeholder until `revealed` is true, then fades in the Spotify image.

```tsx
interface Props { src: string | null; revealed: boolean; size?: number }

export default function AlbumArt({ src, revealed, size = 52 }: Props) {
  return (
    <div style={{ width: size, height: size }}
      className="rounded-md overflow-hidden flex-shrink-0 relative">
      {/* placeholder — always rendered under */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#1a003d] to-[#003d1a]
                      border-2 border-dashed border-np flex items-center justify-center text-2xl">
        🎵
      </div>
      {/* revealed art fades in */}
      {revealed && src && (
        <img src={src} alt=""
          className="absolute inset-0 w-full h-full object-cover rounded-md
                     animate-[fadeIn_.4s_ease]" />
      )}
    </div>
  )
}
```

Add to `tailwind.config.ts` keyframes:
```typescript
keyframes: { fadeIn: { from: { opacity:'0' }, to: { opacity:'1' } } },
animation: { fadeIn: 'fadeIn .4s ease' },
```

---

## `CardSlot.tsx`

Renders a single card tile — face-up (name + year + art) or face-down (hidden).

```tsx
import { Track } from '@spotbeat/types'
import AlbumArt from './AlbumArt'

interface Props {
  track?: Track           // undefined = face-down
  revealed?: boolean      // controls AlbumArt
  isActive?: boolean      // glowing green border (it's the hidden card)
  className?: string
}

export default function CardSlot({ track, revealed = false, isActive, className }: Props) {
  const base = 'rounded-lg p-2 text-center flex-shrink-0 w-[72px] border'
  const style = isActive
    ? `${base} border-dashed border-np shadow-glow-p bg-card`
    : `${base} border-border bg-card`

  return (
    <div className={`${style} ${className ?? ''}`}>
      <AlbumArt src={track?.albumArtUrl ?? null} revealed={revealed} size={52} />
      {track ? (
        <>
          <div className="text-xs font-black bg-gradient-to-r from-ng to-nb bg-clip-text text-transparent mt-1">
            {track.year}
          </div>
          <div className="text-[9px] text-muted truncate max-w-[68px]">{track.name}</div>
        </>
      ) : (
        <div className="text-[9px] text-np mt-1">?</div>
      )}
    </div>
  )
}
```

---

## `Timeline.tsx`

Horizontal scrolling row of `CardSlot`s with `DropZone` slots between them. Centered via flexbox.

```tsx
import { Track } from '@spotbeat/types'
import CardSlot from './CardSlot'

interface DropZoneProps {
  position: number
  active?: boolean   // neon green — valid placement target
  steal?: boolean    // gold — steal token placement
  blocked?: boolean  // greyed out
  label?: string
  onClick?: (pos: number) => void
}

function DropZone({ position, active, steal, blocked, label, onClick }: DropZoneProps) {
  const base = 'w-[26px] h-[64px] rounded-lg border-2 flex items-center justify-center text-sm flex-shrink-0 cursor-pointer'
  const style = blocked
    ? `${base} border-border opacity-40 cursor-not-allowed text-muted`
    : steal
    ? `${base} border-gold text-gold bg-[rgba(255,215,0,.06)] hover:bg-[rgba(255,215,0,.12)]`
    : active
    ? `${base} border-ng text-ng bg-[rgba(0,255,135,.08)] shadow-glow-g`
    : `${base} border-border text-muted hover:border-muted`
  return (
    <div className={style} onClick={() => !blocked && onClick?.(position)}>
      {label ?? '+'}
    </div>
  )
}

interface Props {
  cards: Track[]
  revealedIds: Set<string>     // which cards have had album-art-reveal fired
  activeCardId?: string | null // the hidden card (shown at end as placeholder)
  onPlace?: (position: number) => void  // undefined = not player's turn
  stealMode?: boolean          // show gold steal zones instead of green
  blockedPositions?: number[]  // positions the steal modal blocks
}

export default function Timeline({ cards, revealedIds, activeCardId, onPlace, stealMode, blockedPositions = [] }: Props) {
  return (
    <div className="bg-surface border border-border rounded-xl overflow-hidden">
      <div className="flex items-center gap-[5px] justify-center overflow-x-auto px-4 py-3
                      scrollbar-thin scrollbar-thumb-np scrollbar-track-surface">
        {/* left-edge drop zone */}
        {onPlace && (
          <DropZone position={0} active={!stealMode} steal={stealMode}
            blocked={blockedPositions.includes(0)} onClick={onPlace} label="←" />
        )}

        {cards.map((card, i) => (
          <>
            <CardSlot key={card.id} track={card} revealed={revealedIds.has(card.id)} />
            {onPlace && (
              <DropZone key={`drop-${i+1}`} position={i + 1}
                active={!stealMode} steal={stealMode}
                blocked={blockedPositions.includes(i + 1)}
                onClick={onPlace} />
            )}
          </>
        ))}

        {/* hidden active card placeholder */}
        {activeCardId && (
          <CardSlot isActive />
        )}

        {/* right-edge drop zone (only if no hidden card — hidden card IS the right edge) */}
        {onPlace && !activeCardId && (
          <DropZone position={cards.length} active={!stealMode} steal={stealMode}
            blocked={blockedPositions.includes(cards.length)} onClick={onPlace} label="→" />
        )}
      </div>
    </div>
  )
}
```

---

## `GuessPanel.tsx`

Two inputs with live autocomplete. Imports `searchSongNames` / `searchArtists` from `../lib/spotify`.

```tsx
import { useState } from 'react'
import { searchSongNames, searchArtists } from '../../lib/spotify'
import { socket } from '../../lib/socket'
import { EV } from '@spotbeat/types'

interface AutocompleteInputProps {
  label: string
  placeholder: string
  onSearch: (q: string, cb: (results: string[]) => void) => void
  value: string
  onChange: (v: string) => void
}

function AutocompleteInput({ label, placeholder, onSearch, value, onChange }: AutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [open, setOpen] = useState(false)

  function handleChange(v: string) {
    onChange(v)
    if (v.length < 2) { setSuggestions([]); setOpen(false); return }
    onSearch(v, (results) => { setSuggestions(results); setOpen(results.length > 0) })
  }

  function select(name: string) { onChange(name); setSuggestions([]); setOpen(false) }

  return (
    <div className="relative flex-1">
      <div className="text-[10px] text-muted uppercase tracking-widest mb-1">{label}</div>
      <input
        value={value}
        onChange={e => handleChange(e.target.value)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text
                   focus:outline-none focus:border-np focus:shadow-glow-p transition-all"
      />
      {open && (
        <ul className="absolute z-50 w-full bg-[#16162a] border border-np border-t-0
                       rounded-b-lg overflow-hidden shadow-glow-p">
          {suggestions.map(name => (
            <li key={name}
              className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer
                         hover:bg-surface border-b border-border last:border-0"
              onMouseDown={() => select(name)}>
              <span className="text-base">🎵</span>
              <span className="font-semibold text-text">{name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function GuessPanel() {
  const [songName,   setSongName]   = useState('')
  const [artistName, setArtistName] = useState('')

  function submit() {
    socket.emit(EV.SUBMIT_GUESS, { songName, artistName })
  }

  return (
    <div className="flex flex-col sm:flex-row gap-3 items-end">
      <AutocompleteInput label="Song Name" placeholder="Type song name…"
        onSearch={searchSongNames} value={songName} onChange={setSongName} />
      <AutocompleteInput label="Artist" placeholder="Type artist…"
        onSearch={searchArtists} value={artistName} onChange={setArtistName} />
      <button onClick={submit}
        className="bg-nb text-black font-bold px-5 py-2 rounded-lg text-sm
                   shadow-glow-b hover:brightness-110 transition-all whitespace-nowrap">
        Submit
      </button>
    </div>
  )
}
```

---

## `StealModal.tsx`

Full-screen overlay for token placement. Receives the target player's timeline.

Props:
```typescript
interface Props {
  targetPlayer: Player
  currentCard: Track          // the hidden card (server reveals it after steal)
  blockedPositions: number[]  // positions already taken or original player's guess
  onPlace: (position: number) => void
  onClose: () => void
}
```

Render (match phone mockup 4 in `plan.html`):
- Dark overlay `bg-black/85`
- Header: "🪙 Steal from [name]" + close ✕
- Instruction subtitle
- Horizontal scroll row using `Timeline` with `stealMode` + `blockedPositions` props
- Legend (available gold / blocked red / taken grey)
- Info callout explaining steal rules
- "Cancel — keep token" button at bottom

---

## `PlayerSidebar.tsx`

Desktop: fixed left/right column showing opponent mini-cards.
Mobile: hidden by default, slides up as a bottom sheet when "Players ▸" button is tapped.

```tsx
// On desktop (lg:) render as sidebar column
// On mobile render as fixed bottom sheet triggered by a floating button
```

Each opponent mini-card shows:
- Name + token count (🪙 ×N)
- Row of small tiles (green = card won, purple = card won in Race mode, grey = empty)
- Active player highlighted with `border-nb shadow-glow-b`

---

## `Game.tsx` — Full Layout

Replace the stub. Layout:

**Desktop (lg+):** Three-column grid: `[160px] [1fr] [160px]`
- Left column: `PlayerSidebar` (opponents)
- Center: turn header + active card + `GuessPanel` + `Timeline`
- Right column: your own mini-card + progress bar

**Mobile:** Single column stacked:
- Top bar: turn badge + timer
- Active card + Play button
- `GuessPanel` (full width)
- `Timeline` (full width, horizontal scroll)
- Bottom action bar: token count + "Players ▸" button

Listen to these socket events inside `Game.tsx`:
- `EV.TURN_STARTED` — update whose turn it is, reset guess inputs
- `EV.TIMER_TICK` — update `secondsLeft` state → passed to `TimerRing`
- `EV.GUESS_RESULT` — show per-field token feedback
- `EV.ALBUM_ART_REVEAL` → add trackId to `revealedIds` Set in state
- `EV.PLACEMENT_RESULT` — show correct/wrong toast
- `EV.TOKEN_RESULT` — show steal outcome toast
- `EV.RACE_WINNER` — show banner
- `EV.PLAYBACK_COMMAND` — call `playTrack` / `stopPlayback` from `spotify.ts`
- `EV.GAME_OVER` — navigate to `/room/:id/game-over`

---

## Definition of Done
- `TimerRing` depletes smoothly; green → gold → red as time runs low
- `AlbumArt` shows neon placeholder, then fades in Spotify art when `revealed=true`
- `Timeline` renders cards in order; drop zones are clickable; correct/wrong zone highlighted
- `GuessPanel` autocomplete works: typing "shape" shows song names, typing "ed" shows artist names — no year or artist shown in song suggestions, no year or song shown in artist suggestions
- `StealModal` shows target player's timeline; blocked positions are visually distinct
- Layout is usable at 375px width without horizontal overflow
