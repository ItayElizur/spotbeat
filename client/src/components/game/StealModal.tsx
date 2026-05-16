import { Player } from '@spotbeat/types'
import Timeline from './Timeline'

interface Props {
  targetPlayer: Player
  blockedPositions: number[]
  revealedIds: Set<string>
  revealedArt?: Map<string, string>
  selectedPosition: number | null
  onSelect: (position: number) => void
  onConfirm: () => void
  onClose: () => void
}

export default function StealModal({
  targetPlayer,
  blockedPositions,
  revealedIds,
  revealedArt,
  selectedPosition,
  onSelect,
  onConfirm,
  onClose,
}: Props) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4">
      <div className="w-full max-w-2xl bg-card border border-np rounded-2xl shadow-glow-p overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="font-black text-lg text-white">🪙 Steal from {targetPlayer.name}</h2>
          <button onClick={onClose} className="text-muted hover:text-white text-xl leading-none min-h-[44px] min-w-[44px] flex items-center justify-center">✕</button>
        </div>
        <div className="px-5 py-2">
          <p className="text-muted text-sm mb-3">Pick a slot on their timeline. If your year guess is correct, you steal the card!</p>
          <Timeline
            cards={targetPlayer.timeline}
            revealedIds={revealedIds}
            revealedArt={revealedArt}
            stealMode
            blockedPositions={blockedPositions}
            selectedPosition={selectedPosition}
            onSelect={onSelect}
          />
        </div>
        <div className="px-5 py-4 border-t border-border flex gap-3">
          <button
            onClick={onConfirm}
            disabled={selectedPosition === null}
            className="flex-1 py-2 rounded-lg bg-gradient-to-r from-gold to-[#ffaa00] text-black font-bold
                       disabled:opacity-40 disabled:cursor-not-allowed"
          >
            🪙 Place Token
          </button>
          <button onClick={onClose}
            className="py-2 px-4 rounded-lg border border-border text-muted hover:text-white hover:border-muted transition-all text-sm">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
