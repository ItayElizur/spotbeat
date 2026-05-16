interface Props { secondsLeft: number; total?: number }

export default function TimerRing({ secondsLeft, total = 30 }: Props) {
  const pct = Math.max(0, secondsLeft / total)
  const r = 22, circ = 2 * Math.PI * r
  const color = secondsLeft > 10 ? '#00ff87' : secondsLeft > 5 ? '#ffd700' : '#ff4466'
  const glow = secondsLeft > 10
    ? 'drop-shadow(0 0 6px #00ff87)'
    : secondsLeft > 5
    ? 'drop-shadow(0 0 6px #ffd700)'
    : 'drop-shadow(0 0 6px #ff4466)'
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
