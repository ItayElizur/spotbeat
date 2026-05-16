import EQBars from './EQBars'

interface Props {
  src: string | null
  revealed: boolean
  size?: number
  playing?: boolean
  showEQ?: boolean
}

export default function AlbumArt({ src, revealed, size = 52, playing = false, showEQ = false }: Props) {
  return (
    <div
      style={{ width: size, height: size }}
      className="rounded-xl overflow-hidden flex-shrink-0 relative border-2 border-np shadow-glow-p"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-[#1a003d] to-[#003d1a] flex items-center justify-center text-4xl">
        🎵
      </div>
      {revealed && src && (
        <img
          src={src}
          alt=""
          onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
          className="absolute inset-0 w-full h-full object-cover animate-fadeIn"
        />
      )}
      {showEQ && (
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/75 to-transparent">
          <EQBars playing={playing} />
        </div>
      )}
    </div>
  )
}
