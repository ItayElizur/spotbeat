import { useState } from 'react'
import { searchSongNames, searchArtists } from '../../lib/spotify'

interface AutocompleteInputProps {
  label: string
  placeholder: string
  onSearch: (q: string, cb: (results: string[]) => void) => void
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}

function AutocompleteInput({ label, placeholder, onSearch, value, onChange, disabled }: AutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [open, setOpen] = useState(false)

  function handleChange(v: string) {
    onChange(v)
    if (v.length < 2) { setSuggestions([]); setOpen(false); return }
    onSearch(v, (results) => { setSuggestions(results); setOpen(results.length > 0) })
  }

  function select(name: string) { onChange(name); setSuggestions([]); setOpen(false) }

  return (
    <div className="relative flex-1 min-w-0">
      <div className="text-[10px] text-muted uppercase tracking-widest mb-1">{label}</div>
      <input
        value={value}
        onChange={e => handleChange(e.target.value)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-white
                   focus:outline-none focus:border-np focus:shadow-glow-p transition-all
                   disabled:opacity-50 disabled:cursor-not-allowed"
      />
      {open && (
        <ul className="absolute z-50 w-full bg-[#16162a] border border-np border-t-0
                       rounded-b-lg max-h-48 overflow-y-auto shadow-glow-p">
          {suggestions.map((name, idx) => (
            <li key={`${name}-${idx}`}
              className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer
                         hover:bg-[rgba(180,79,255,.1)] border-b border-border last:border-0"
              onMouseDown={() => select(name)}>
              <span>🎵</span>
              <span className="font-semibold text-white">{name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface Props {
  songName: string
  artistName: string
  onSongName: (v: string) => void
  onArtistName: (v: string) => void
  disabled?: boolean
  /** When provided, renders a Submit button for race mode */
  onRaceSubmit?: () => void
}

export default function GuessPanel({ songName, artistName, onSongName, onArtistName, disabled = false, onRaceSubmit }: Props) {
  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex gap-2">
        <AutocompleteInput
          label="Song Name"
          placeholder="Type song name…"
          onSearch={searchSongNames}
          value={songName}
          onChange={onSongName}
          disabled={disabled}
        />
        <AutocompleteInput
          label="Artist"
          placeholder="Type artist…"
          onSearch={searchArtists}
          value={artistName}
          onChange={onArtistName}
          disabled={disabled}
        />
      </div>
      {onRaceSubmit && (
        <button
          onClick={onRaceSubmit}
          disabled={disabled || (!songName.trim() && !artistName.trim())}
          className="px-[22px] py-2.5 border-none bg-nb text-black font-extrabold text-sm rounded-lg
                     shadow-glow-b hover:brightness-110 transition-all
                     disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Submit Guess
        </button>
      )}
    </div>
  )
}
