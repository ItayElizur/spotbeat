interface Props {
  playing: boolean
}

export default function EQBars({ playing }: Props) {
  return (
    <div className={`flex items-end gap-[3px] h-8 px-4 pb-1 ${playing ? 'eq-playing' : ''}`}>
      {[1, 2, 3, 4, 5].map(i => (
        <div
          key={i}
          className={`eq-bar eq-bar-${i} flex-1 rounded-[2px_2px_0_0] bg-ng`}
          style={{ boxShadow: playing ? '0 0 6px #00ff87' : 'none' }}
        />
      ))}
    </div>
  )
}
