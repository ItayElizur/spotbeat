export default function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const cls = { sm: 'text-xl', md: 'text-3xl', lg: 'text-5xl' }[size]
  return (
    <span className={`font-black tracking-tight ${cls}`}>
      <span className="bg-gradient-to-br from-ng to-nb bg-clip-text text-transparent">Beat</span>
      <span>Spot</span>
    </span>
  )
}
