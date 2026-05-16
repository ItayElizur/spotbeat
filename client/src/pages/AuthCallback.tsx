import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { handleAuthCallback } from '../lib/spotify'

export default function AuthCallback() {
  const navigate = useNavigate()
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('code')
    if (!code) { navigate('/'); return }

    handleAuthCallback(code)
      .then(() => {
        if (window.opener && window.opener !== window) {
          window.close()
        } else {
          navigate(localStorage.getItem('auth_return') ?? '/')
        }
      })
      .catch((err) => {
        console.error('Auth failed:', err)
        if (window.opener && window.opener !== window) window.close()
        else navigate('/')
      })
  }, [navigate])

  return (
    <div className="flex items-center justify-center min-h-screen bg-bg">
      <p className="text-muted text-lg">Connecting to Spotify…</p>
    </div>
  )
}
