import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg:      '#08080f',
        card:    '#111120',
        surface: '#1a1a2e',
        border:  '#2a2a45',
        muted:   '#8888aa',
        ng:      '#00ff87',   // neon green
        np:      '#b44fff',   // neon purple
        nb:      '#00d4ff',   // neon blue
        nk:      '#ff2d9b',   // neon pink
        gold:    '#ffd700',
        danger:  '#ff4466',
      },
      boxShadow: {
        'glow-g': '0 0 18px rgba(0,255,135,.35)',
        'glow-p': '0 0 18px rgba(180,79,255,.35)',
        'glow-b': '0 0 18px rgba(0,212,255,.35)',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: {
        fadeIn: 'fadeIn .4s ease',
      },
    },
  },
  plugins: [],
} satisfies Config
