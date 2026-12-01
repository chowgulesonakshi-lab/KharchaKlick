import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Transactions from './pages/Transactions'
import Budgets from './pages/Budgets'
import Insights from './pages/Insights'
import AIAssistant from './components/AIAssistant'
import { ScreenContextProvider } from './context/ScreenContext'
import './App.css'

function GuestRoute({ children }) {
  const { user, isLoading } = useAuth()

  if (isLoading) return <div className="app-loading">Loading KharchaKlick...</div>
  return user ? <Navigate to="/dashboard" replace /> : children
}

function App() {
  const { user } = useAuth()
  const location = useLocation()
  const showAssistant = user && !['/login', '/register'].includes(location.pathname)

  return (
    <ScreenContextProvider>
      <>
      <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
      <Route path="/register" element={<GuestRoute><Register /></GuestRoute>} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/transactions" element={<ProtectedRoute><Transactions /></ProtectedRoute>} />
      <Route path="/budgets" element={<ProtectedRoute><Budgets /></ProtectedRoute>} />
      <Route path="/insights" element={<ProtectedRoute><Insights /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    {showAssistant && <AIAssistant />}
      </>
    </ScreenContextProvider>
  )
}

export default App
