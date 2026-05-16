interface Props {
  count: number
  canUse: boolean
  onUse: () => void
}

export default function TokenBadge({ count, canUse, onUse }: Props) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-gold font-black text-sm">🪙 {count}</span>
      {canUse && count > 0 && (
        <button
          onClick={onUse}
          className="text-xs font-bold bg-gradient-to-r from-gold to-amber-400 text-black
                     px-3 py-1 rounded-full hover:brightness-110 transition-all min-h-[44px]">
          Use Token
        </button>
      )}
    </div>
  )
}
