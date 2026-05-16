import { Track } from '@spotbeat/types'

interface Props {
  track?: Track
  revealed?: boolean
  isActive?: boolean
  artUrl?: string
}

export default function CardSlot({ track, revealed = false, isActive, artUrl }: Props) {
  const imgSrc = artUrl ?? track?.albumArtUrl ?? null
  const showImg = revealed && !!imgSrc

  return (
    <div
      className={`flex-shrink-0 w-[90px] bg-bg rounded-[10px] overflow-hidden cursor-pointer
                  border border-border transition-all hover:-translate-y-1.5 hover:shadow-glow-p
                  ${isActive ? 'border-dashed border-np shadow-glow-p animate-pulse' : ''}`}
      style={{ borderTop: isActive ? undefined : '3px solid transparent',
               borderImage: isActive ? undefined : 'linear-gradient(135deg,#00ff87,#00d4ff) 1' }}
    >
      {/* Art */}
      <div className="w-full h-[90px] bg-gradient-to-br from-[#1a003d] to-[#003d1a] flex items-center justify-center text-3xl relative overflow-hidden">
        {!isActive && <span>🎵</span>}
        {isActive && <span className="text-4xl">❓</span>}
        {showImg && (
          <img
            src={imgSrc}
            alt=""
            onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
            className="absolute inset-0 w-full h-full object-cover animate-fadeIn"
          />
        )}
      </div>
      {/* Year */}
      <div className="text-[15px] font-black text-center pt-[5px] pb-[2px] px-1
                      bg-gradient-to-r from-ng to-nb bg-clip-text text-transparent">
        {track?.year ?? '?'}
      </div>
      {/* Name */}
      <div className="text-[9px] text-muted text-center px-1 pb-[7px] truncate">
        {track?.name ?? (isActive ? 'Hidden' : '—')}
      </div>
    </div>
  )
}
