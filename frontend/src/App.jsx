import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Transactions from './pages/Transactions'
import Budgets from './pages/Budgets'
import Insights from './pages/Insights'
import ReceiptScanner from './pages/ReceiptScanner'
import SavingsCoach from './pages/SavingsCoach'
import ProtectedRoute from './components/ProtectedRoute'
import './App.css'

function GuestRoute({ children }) {
  return children
}

function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('kharchaklick_theme') || 'light'
    } catch {
      return 'light'
    }
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('kharchaklick_theme', theme)
    } catch {
      // Theme still applies for this session when storage is unavailable.
    }
  }, [theme])

  return (
    <>
      <button
        type="button"
        className="theme-toggle"
        onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 99999, display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 16px', border: '1px solid var(--line)', borderRadius: 24, color: 'var(--ink)', background: 'var(--surface)', boxShadow: '0 5px 22px rgba(0,0,0,.2)', fontSize: 13, fontWeight: 750, cursor: 'pointer' }}
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      </button>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
        <Route path="/register" element={<GuestRoute><Register /></GuestRoute>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/receipts" element={<ReceiptScanner />} />
          <Route path="/budgets" element={<Budgets />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/savings-coach" element={<SavingsCoach />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default App
