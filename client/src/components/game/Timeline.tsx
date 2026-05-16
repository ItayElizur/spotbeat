import React from 'react'
import { Track } from '@spotbeat/types'
import CardSlot from './CardSlot'

interface DropZoneProps {
  position: number
  selected: boolean
  selectedIndex?: number   // 1-based order in multi-select list; 0 or undefined = not selected
  steal?: boolean
  blocked?: boolean
  hasToken?: boolean
  onSelect?: (pos: number) => void
}

function DropZone({ position, selected, selectedIndex, steal, blocked, hasToken, onSelect }: DropZoneProps) {
  const base = 'flex-shrink-0 w-[50px] h-[120px] flex items-center justify-center cursor-pointer relative'

  const innerBase = 'w-[34px] h-[96px] border-2 border-dashed rounded-[7px] flex items-center justify-center text-[22px] font-light transition-all relative'
  const innerStyle = blocked
    ? `${innerBase} border-border text-border opacity-40 cursor-not-allowed`
    : steal
    ? selected
      ? `${innerBase} border-gold bg-[rgba(255,215,0,.18)] text-gold shadow-[0_0_14px_rgba(255,215,0,.3)]`
      : `${innerBase} border-[rgba(255,215,0,.4)] text-[rgba(255,215,0,.6)] hover:border-gold hover:bg-[rgba(255,215,0,.08)]`
    : selected
    ? `${innerBase} border-np text-np bg-[rgba(180,79,255,.07)] drop-pulse`
    : `${innerBase} border-border text-border hover:border-np hover:text-np hover:bg-[rgba(180,79,255,.07)]`

  return (
    <div className={base} onClick={() => !blocked && onSelect?.(position)}>
      <div className={innerStyle}>
        {hasToken || (steal && selected) ? (
          <span className="text-gold text-lg leading-none">🪙</span>
        ) : selected && selectedIndex !== undefined && selectedIndex > 0 ? (
          <span className="text-np font-black text-lg leading-none">{selectedIndex}</span>
        ) : (
          <span>＋</span>
        )}
      </div>
      {selected && !steal && !selectedIndex && (
        <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap
                        bg-np text-white text-[10px] font-black px-2 py-0.5 rounded z-10">
          ✔ Place here
        </div>
      )}
    </div>
  )
}

interface Props {
  cards: Track[]
  revealedIds: Set<string>
  revealedArt?: Map<string, string>
  selectedPosition?: number | null
  selectedPositions?: number[]
  onSelect?: (position: number) => void
  stealMode?: boolean
  blockedPositions?: number[]
  tokenPositions?: number[]
}

export default function Timeline({
  cards,
  revealedIds,
  revealedArt,
  selectedPosition = null,
  selectedPositions,
  onSelect,
  stealMode,
  blockedPositions = [],
  tokenPositions = [],
}: Props) {
  const interactive = !!onSelect
  const multiSelect = selectedPositions !== undefined

  function isSelected(pos: number): boolean {
    if (multiSelect) return selectedPositions!.includes(pos)
    return selectedPosition === pos
  }

  function getSelectedIndex(pos: number): number | undefined {
    if (!multiSelect) return undefined
    const idx = selectedPositions!.indexOf(pos)
    return idx >= 0 ? idx + 1 : undefined
  }

  return (
    <div className="overflow-x-auto pb-8" style={{ WebkitOverflowScrolling: 'touch' }}>
      <div className="flex items-center" style={{ margin: '0 auto', width: 'max-content' }}>
        {interactive && (
          <DropZone
            position={0}
            selected={isSelected(0)}
            selectedIndex={getSelectedIndex(0)}
            steal={stealMode}
            blocked={blockedPositions.includes(0)}
            hasToken={tokenPositions.includes(0)}
            onSelect={onSelect}
          />
        )}
        {cards.map((card, i) => (
          <React.Fragment key={card.id}>
            <CardSlot
              track={card}
              revealed={revealedIds.has(card.id)}
              artUrl={revealedArt?.get(card.id)}
            />
            {interactive && (
              <DropZone
                position={i + 1}
                selected={isSelected(i + 1)}
                selectedIndex={getSelectedIndex(i + 1)}
                steal={stealMode}
                blocked={blockedPositions.includes(i + 1)}
                hasToken={tokenPositions.includes(i + 1)}
                onSelect={onSelect}
              />
            )}
          </React.Fragment>
        ))}
        {!interactive && cards.length === 0 && (
          <span className="text-muted text-xs italic px-4">No cards yet</span>
        )}
      </div>
    </div>
  )
}
