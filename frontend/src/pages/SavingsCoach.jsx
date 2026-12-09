import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Bot, Lightbulb, LoaderCircle, PiggyBank, Sparkles, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { aiChatApi } from '../services/api'
import './SavingsCoach.css'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export default function SavingsCoach() {
  const { user } = useAuth()
  const [goal, setGoal] = useState('5000')
  const [timeframe, setTimeframe] = useState('3')
  const [answer, setAnswer] = useState('')
  const [source, setSource] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function buildPlan(event) {
    event.preventDefault()
    const amount = Number(goal)
    const months = Number(timeframe)
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(months) || months < 1) {
      setError('Enter a valid savings goal and timeline.')
      return
    }
    setLoading(true)
    setError('')
    setAnswer('')
    try {
      const message = `Act as my personalized savings coach. Help me plan to save ₹${amount.toLocaleString('en-IN')} over ${months} months. Calculate the required monthly contribution, compare it with my recorded current-month income, expenses and net balance, and use my actual expense categories and budget overruns to suggest realistic reductions. Clearly distinguish recorded figures from assumptions. If income is missing or the goal is not affordable from the recorded balance, say so honestly and ask for the one missing detail. Give me a concise month-by-month action plan and 3 practical actions. Do not invent financial data.`
      const { data } = await aiChatApi.send({ message })
      setAnswer(data.message?.content || 'Mitra could not create a plan from the response.')
      setSource(data.source || '')
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || 'Mitra is unavailable right now. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'
  const monthlyTarget = Number(goal) > 0 && Number(timeframe) > 0 ? Number(goal) / Number(timeframe) : 0

  return (
    <div className="dashboard-layout savings-coach-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link" to="/dashboard"><Wallet size={18} /><span>Dashboard</span></Link>
        <Link className="sidebar-link" to="/transactions"><ArrowRight size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link" to="/insights"><Lightbulb size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link active" to="/savings-coach"><Sparkles size={18} /><span>Savings Coach</span></Link>
        <div className="sidebar-footer">Your money, understood.<br />Small steps. Better habits.</div>
      </aside>
      <main className="dashboard-main">
        <header className="topbar">
          <Link className="savings-back" to="/dashboard"><ArrowLeft size={17} /> Back to dashboard</Link>
          <div className="user-menu"><span className="user-avatar">{initials}</span><span className="user-name">{user?.name || 'Your account'}</span></div>
        </header>
        <section className="dashboard-content savings-content">
          <div className="savings-hero">
            <span className="eyebrow"><Sparkles size={14} /> MITRA · PERSONAL FINANCE</span>
            <h1>Your personal savings coach</h1>
            <p>Turn your savings goal into a realistic plan, grounded in your recorded income, expenses and budgets.</p>
          </div>
          <div className="savings-grid">
            <section className="panel savings-form-panel">
              <div className="savings-panel-title"><span className="savings-icon"><PiggyBank size={21} /></span><div><h2>Set your savings goal</h2><p>Choose a target and when you want to reach it.</p></div></div>
              <form onSubmit={buildPlan} className="savings-form">
                <label htmlFor="savings-goal">How much do you want to save?</label>
                <div className="savings-amount-input"><span>₹</span><input id="savings-goal" type="number" min="1" step="100" value={goal} onChange={(event) => setGoal(event.target.value)} required /></div>
                <label htmlFor="savings-timeframe">Target timeline</label>
                <select id="savings-timeframe" value={timeframe} onChange={(event) => setTimeframe(event.target.value)}>
                  <option value="1">1 month</option><option value="2">2 months</option><option value="3">3 months</option><option value="6">6 months</option><option value="9">9 months</option><option value="12">12 months</option>
                </select>
                <div className="savings-monthly-target"><span>Required monthly contribution</span><strong>{currency.format(monthlyTarget)}</strong></div>
                <button className="primary-button savings-submit" type="submit" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={17} /> Building your plan...</> : <><Sparkles size={17} /> Build my savings plan</>}</button>
              </form>
              {error && <p className="savings-error" role="alert">{error}</p>}
              <p className="savings-disclaimer">Suggestions are based on recorded activity and are educational, not guaranteed outcomes. Keep essential expenses and upcoming bills in mind.</p>
            </section>
            <section className="panel savings-result-panel">
              <div className="savings-panel-title"><span className="savings-icon"><Bot size={21} /></span><div><h2>Your Mitra action plan</h2><p>Personalized guidance from your finance activity.</p></div></div>
              {answer ? <div className="savings-answer"><div className="savings-source">{source === 'ai' ? 'Generated with your configured AI model' : 'Built-in guidance · AI service unavailable'}</div>{answer.split('\n').filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}</div> : <div className="savings-empty"><div className="savings-empty-icon"><Sparkles size={25} /></div><strong>Your next savings milestone starts here.</strong><p>Set a goal and Mitra will review your recorded finances, check whether the target looks achievable, and suggest practical adjustments.</p></div>}
            </section>
          </div>
        </section>
      </main>
    </div>
  )
}
