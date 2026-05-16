import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { GameProvider } from './context/GameContext'
import Home from './pages/Home'
import Lobby from './pages/Lobby'
import Game from './pages/Game'
import GameOver from './pages/GameOver'
import AuthCallback from './pages/AuthCallback'

export default function App() {
  return (
    <GameProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/"                       element={<Home />} />
          <Route path="/room/:roomId"           element={<Lobby />} />
          <Route path="/room/:roomId/game"      element={<Game />} />
          <Route path="/room/:roomId/game-over" element={<GameOver />} />
          <Route path="/auth/callback"          element={<AuthCallback />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </GameProvider>
  )
}
