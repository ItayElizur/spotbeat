import React from 'react'

export default function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg text-white">
      <main className="max-w-[1160px] mx-auto px-4 sm:px-6">{children}</main>
    </div>
  )
}
